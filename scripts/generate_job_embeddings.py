"""
SENKU Block 4.2 — LinkedIn job evidence chunking and embedding.

Reads linkedin_2024.job_summaries, preserves paragraph boundaries while
removing trailing scraping controls, chunks with the previous SENKU strategy,
generates normalized 384-dimensional embeddings, and writes ONLY to
linkedin_2024.job_evidence_chunks.

All database changes are one transaction. A failed run rolls back.
A successful rerun replaces chunks only for the LinkedIn source jobs.
"""

import re
import sys
from pathlib import Path
import time
from collections import Counter

import psycopg
from sentence_transformers import SentenceTransformer

# Support direct execution from the scripts directory.
if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database_config import get_database_url

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
MAX_WORDS = 180
OVERLAP_WORDS = 25
HARD_SPLIT_WORDS = 150
EMBED_BATCH_SIZE = 64

SOURCE_QUERY = """
SELECT jp.job_link, jp.family, jp.job_level, js.job_summary
FROM linkedin_2024.job_postings AS jp
INNER JOIN linkedin_2024.job_summaries AS js ON js.job_link = jp.job_link
WHERE jp.family IN (
    'SOFTWARE', 'DATA', 'AI_ML', 'CLOUD',
    'SECURITY', 'QA', 'ARCHITECTURE'
)
AND NULLIF(BTRIM(js.job_summary), '') IS NOT NULL
ORDER BY jp.family, jp.job_level, jp.job_link;
"""

stats = Counter()


def clean_summary(text):
    """Remove trailing UI controls while preserving paragraph boundaries."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(
        r"(\s*(Show more|Show less))+\s*$", "", text, flags=re.IGNORECASE
    )
    paragraphs = []
    for paragraph in re.split(r"\n\s*\n", text):
        paragraph = re.sub(r"[ \t\n]+", " ", paragraph).strip()
        if paragraph:
            paragraphs.append(paragraph)
    return "\n\n".join(paragraphs)


def word_count(text):
    return len(text.split())


def split_into_sentences(text):
    return [
        sentence.strip()
        for sentence in re.split(r"(?<=[.!?])\s+", text)
        if sentence.strip()
    ]


def hard_split_words(text, limit=HARD_SPLIT_WORDS):
    stats["hard_split_fallbacks"] += 1
    words = text.split()
    return [" ".join(words[i:i + limit]) for i in range(0, len(words), limit)]


def chunk_job(job_link, family, job_level, clean_text):
    """Paragraph-first, sentence-second, hard-split fallback chunker."""
    safe_blocks = []

    for paragraph in clean_text.split("\n\n"):
        paragraph = paragraph.strip()
        if not paragraph:
            continue
        if word_count(paragraph) > MAX_WORDS:
            stats["sentence_splits"] += 1
            for sentence in split_into_sentences(paragraph):
                if word_count(sentence) > MAX_WORDS:
                    safe_blocks.extend(hard_split_words(sentence))
                else:
                    safe_blocks.append(sentence)
        else:
            safe_blocks.append(paragraph)

    chunks = []
    current_text = ""

    for block in safe_blocks:
        block_words = word_count(block)
        current_words = word_count(current_text)

        if current_text and current_words + block_words > MAX_WORDS:
            chunk_text = current_text.strip()
            chunks.append({
                "job_link": job_link,
                "family": family,
                "job_level": job_level,
                "chunk_index": len(chunks),
                "chunk_text": chunk_text,
                "word_count": word_count(chunk_text),
            })

            allowed_overlap = max(
                0, min(OVERLAP_WORDS, MAX_WORDS - block_words)
            )
            overlap_text = (
                " ".join(current_text.split()[-allowed_overlap:])
                if allowed_overlap else ""
            )
            current_text = (
                overlap_text + " " + block if overlap_text else block
            )
        else:
            current_text = (
                current_text + " " + block if current_text else block
            )

    if current_text.strip():
        chunk_text = current_text.strip()
        chunks.append({
            "job_link": job_link,
            "family": family,
            "job_level": job_level,
            "chunk_index": len(chunks),
            "chunk_text": chunk_text,
            "word_count": word_count(chunk_text),
        })

    for chunk in chunks:
        if not 0 < chunk["word_count"] <= MAX_WORDS:
            raise ValueError(
                f"Invalid chunk size for {job_link}: {chunk['word_count']}"
            )
    return chunks


def main():
    database_url = get_database_url()
    print("SENKU Block 4.2 — evidence chunking and embeddings")
    print(f"Model: {MODEL_NAME}")
    print(
        f"Max words: {MAX_WORDS} | overlap: {OVERLAP_WORDS} | "
        f"embedding batch: {EMBED_BATCH_SIZE}"
    )

    print("\n1. Loading cached model...")
    model = SentenceTransformer(MODEL_NAME, local_files_only=True)
    if model.get_sentence_embedding_dimension() != 384:
        raise RuntimeError("Expected 384-dimensional embeddings.")

    started = time.perf_counter()
    print("2. Fetching LinkedIn source summaries...")

    with psycopg.connect(database_url) as conn:
        with conn.cursor() as cur:
            cur.execute(SOURCE_QUERY)
            source_rows = cur.fetchall()

        print(f"   Source jobs: {len(source_rows):,}")
        all_chunks = []
        jobs_with_zero_chunks = 0

        for row_number, (job_link, family, job_level, raw_summary) in enumerate(
            source_rows, start=1
        ):
            cleaned = clean_summary(raw_summary or "")
            job_chunks = chunk_job(job_link, family, job_level, cleaned)
            if not job_chunks:
                jobs_with_zero_chunks += 1
            all_chunks.extend(job_chunks)

            if row_number % 2000 == 0:
                print(
                    f"   Chunked {row_number:,}/{len(source_rows):,} jobs; "
                    f"{len(all_chunks):,} chunks"
                )

        if not all_chunks:
            raise RuntimeError("No chunks generated; refusing database write.")

        print(f"\n3. Embedding {len(all_chunks):,} chunks...")
        embeddings = model.encode(
            [chunk["chunk_text"] for chunk in all_chunks],
            batch_size=EMBED_BATCH_SIZE,
            convert_to_numpy=True,
            normalize_embeddings=True,
            show_progress_bar=True,
        )
        if embeddings.shape != (len(all_chunks), 384):
            raise RuntimeError(f"Unexpected embedding shape: {embeddings.shape}")

        print("\n4. Replacing MVP chunks in one transaction...")
        with conn.cursor() as cur:
            # Only the new LinkedIn evidence table is touched.
            cur.executemany(
                """
                DELETE FROM linkedin_2024.job_evidence_chunks
                WHERE job_link = %s;
                """,
                [(row[0],) for row in source_rows],
            )

            insert_sql = """
                INSERT INTO linkedin_2024.job_evidence_chunks
                    (job_link, family, job_level, chunk_index,
                     chunk_text, word_count, embedding)
                VALUES (%s, %s, %s, %s, %s, %s, %s::vector);
            """

            for start in range(0, len(all_chunks), EMBED_BATCH_SIZE):
                chunk_batch = all_chunks[start:start + EMBED_BATCH_SIZE]
                vector_batch = embeddings[start:start + EMBED_BATCH_SIZE]
                values = []
                for chunk, vector in zip(chunk_batch, vector_batch):
                    vector_text = "[" + ",".join(
                        str(float(value)) for value in vector
                    ) + "]"
                    values.append((
                        chunk["job_link"], chunk["family"], chunk["job_level"],
                        chunk["chunk_index"], chunk["chunk_text"],
                        chunk["word_count"], vector_text,
                    ))
                cur.executemany(insert_sql, values)
                print(
                    f"   Inserted {min(start + len(values), len(all_chunks)):,}"
                    f"/{len(all_chunks):,} chunks"
                )

        # Successful exit from the connection context commits the transaction.

    word_counts = [chunk["word_count"] for chunk in all_chunks]
    family_counts = Counter(chunk["family"] for chunk in all_chunks)
    elapsed = time.perf_counter() - started

    print("\n=== BLOCK 4.2 FINAL REPORT ===")
    print(f"source_jobs_fetched       : {len(source_rows):,}")
    print(f"chunks_created            : {len(all_chunks):,}")
    print(f"jobs_with_zero_chunks     : {jobs_with_zero_chunks:,}")
    print(f"min_chunk_words           : {min(word_counts)}")
    print(f"max_chunk_words           : {max(word_counts)}")
    print(f"chunks_over_180           : {sum(n > MAX_WORDS for n in word_counts)}")
    print(f"sentence_splits           : {stats['sentence_splits']:,}")
    print(f"hard_split_fallbacks      : {stats['hard_split_fallbacks']:,}")
    print(f"embedding_dimension       : {embeddings.shape[1]}")
    print("embedding_normalized      : True")
    print(f"elapsed_seconds           : {elapsed:.1f}")
    print("chunks_by_family:")
    for family, count in sorted(family_counts.items()):
        print(f"  {family:14s}: {count:,}")
    print("==============================")


if __name__ == "__main__":
    main()
