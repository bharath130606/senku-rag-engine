"""
SENKU semantic evidence retrieval with unique-job diversity.

Returns at most one (the most relevant) evidence chunk per distinct job_link.
Uses the same local sentence-transformer model and hardcoded PostgreSQL DSN
as generate_job_embeddings.py. Move the DSN to environment configuration
during Block 5 (FastAPI integration).
"""

import argparse
import sys
from pathlib import Path

import psycopg
from pgvector import Vector
from pgvector.psycopg import register_vector
from sentence_transformers import SentenceTransformer

# Support direct execution from the scripts directory.
if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database_config import get_database_url


MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
MODEL_LOCAL_ONLY = True

ALLOWED_FAMILIES = (
    "SOFTWARE",
    "DATA",
    "AI_ML",
    "CLOUD",
    "SECURITY",
    "QA",
    "ARCHITECTURE",
)
ALLOWED_LEVELS = ("Associate", "Mid senior")


def parse_args():
    parser = argparse.ArgumentParser(
        description=(
            "Retrieve semantically relevant job-evidence chunks, "
            "with at most one result per distinct job."
        )
    )
    parser.add_argument("--family", default="AI_ML", choices=ALLOWED_FAMILIES)
    parser.add_argument("--level", default="Associate", choices=ALLOWED_LEVELS)
    parser.add_argument("--query", default="Machine Learning")
    parser.add_argument("--top-k", type=int, default=5)
    args = parser.parse_args()

    if not args.query.strip():
        parser.error("--query cannot be empty.")
    if not 1 <= args.top_k <= 50:
        parser.error("--top-k must be between 1 and 50.")

    args.query = args.query.strip()
    return args


def main():
    args = parse_args()
    database_url = get_database_url()

    print("SENKU semantic evidence retrieval (unique jobs)")
    print(f"Role family : {args.family}")
    print(f"Job level   : {args.level}")
    print(f"Query       : {args.query}")
    print(f"Top K       : {args.top_k}")
    print("Diversity   : at most one result per distinct job_link")
    print(f"Model       : {MODEL_NAME}")
    print()

    print("Loading local embedding model...")
    model = SentenceTransformer(MODEL_NAME, local_files_only=MODEL_LOCAL_ONLY)

    dimension = model.get_embedding_dimension()
    if dimension != 384:
        raise RuntimeError(
            f"Expected 384-dimensional embeddings, but model returned {dimension}."
        )

    query_embedding = model.encode(
        args.query,
        normalize_embeddings=True,
        convert_to_numpy=True,
    )
    if query_embedding.shape != (384,):
        raise RuntimeError(
            f"Expected query embedding shape (384,), got {query_embedding.shape}."
        )

    print("Query embedding generated (384 dimensions, normalized).")
    print("Connecting to PostgreSQL...")

    # DISTINCT ON selects the closest chunk for each job_link first.
    # The outer query then ranks those unique jobs by their best chunk distance.
    # This guarantees that the final top-k contains no repeated job_link values.
    sql = """
        SELECT
            job_link,
            family,
            job_level,
            chunk_index,
            chunk_text,
            1 - distance AS similarity
        FROM (
            SELECT DISTINCT ON (job_link)
                job_link,
                family,
                job_level,
                chunk_index,
                chunk_text,
                embedding <=> %s AS distance
            FROM linkedin_2024.job_evidence_chunks
            WHERE family = %s
              AND job_level = %s
              AND embedding IS NOT NULL
              AND BTRIM(chunk_text) !~* '^https?://\\S+$'
            ORDER BY job_link, embedding <=> %s
        ) AS best_chunk_per_job
        ORDER BY distance ASC
        LIMIT %s;
    """

    with psycopg.connect(database_url) as conn:
        register_vector(conn)
        with conn.cursor() as cur:
            # Retain the configured HNSW search breadth for this connection.
            cur.execute("SET hnsw.ef_search = 100;")
            vector = Vector(query_embedding.tolist())
            cur.execute(
                sql,
                (vector, args.family, args.level, vector, args.top_k),
            )
            rows = cur.fetchall()

    print()
    print(f"Retrieved {len(rows)} distinct job(s).")
    print("=" * 88)

    if not rows:
        print("No matching evidence chunks were found for this family/level filter.")
        return

    returned_job_links = set()

    for rank, row in enumerate(rows, start=1):
        job_link, family, level, chunk_index, chunk_text, similarity = row

        # Defensive assertion: the SQL should already guarantee this.
        if job_link in returned_job_links:
            raise RuntimeError(f"Duplicate job_link returned: {job_link}")
        returned_job_links.add(job_link)

        print(f"\n[{rank}] Similarity: {float(similarity):.4f}")
        print(f"Family: {family} | Level: {level} | Chunk index: {chunk_index}")
        print(f"Job link: {job_link}")
        print("Evidence:")
        print(chunk_text)
        print("-" * 88)

    print(f"\nUnique jobs verified: {len(returned_job_links)}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nRetrieval cancelled.", file=sys.stderr)
        raise SystemExit(130)
