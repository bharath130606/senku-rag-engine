
"""
SENKU — Layer 1: Skill Candidate Parser

Purpose:
    Read raw comma-separated job skill text and insert individual
    candidate phrases into linkedin_2024.skill_candidates.

This script ONLY:
    1. Reads source job skill records.
    2. Splits on commas.
    3. Trims surrounding whitespace.
    4. Skips empty fragments.
    5. Preserves the original position of each fragment.
    6. Inserts candidate phrases.

It does NOT:
    - Classify phrases.
    - Normalize skill names.
    - Remove duplicate phrases.
    - Call an LLM or embedding model.

Idempotency:
    The unique constraint on (job_link, phrase_index), together with
    ON CONFLICT DO NOTHING, prevents duplicate inserts on reruns.
"""

import sys
from pathlib import Path

import psycopg2
from psycopg2.extras import execute_values

# Support direct execution from the scripts directory.
if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database_config import get_database_url


# ---------------------------------------------------------
# 1. Configuration
# ---------------------------------------------------------

SCHEMA = "linkedin_2024"
SOURCE_TABLE = "job_skills"
TARGET_TABLE = "skill_candidates"

# Number of source rows fetched at a time.
FETCH_BATCH_SIZE = 1000

# Number of candidate rows inserted in one batch.
INSERT_BATCH_SIZE = 5000


# ---------------------------------------------------------
# 2. Database operations
# ---------------------------------------------------------

def get_initial_candidate_count(cursor):
    """Return the number of candidate rows before parsing."""

    cursor.execute(
        f"""
        SELECT COUNT(*)
        FROM {SCHEMA}.{TARGET_TABLE};
        """
    )

    return cursor.fetchone()[0]


def insert_candidate_batch(cursor, candidates):
    """
    Insert a batch of candidate phrases.

    Existing (job_link, phrase_index) combinations are skipped.
    Returns the number of rows actually inserted.
    """

    if not candidates:
        return 0

    insert_sql = f"""
        INSERT INTO {SCHEMA}.{TARGET_TABLE}
            (job_link, phrase_index, raw_phrase)
        VALUES %s
        ON CONFLICT (job_link, phrase_index) DO NOTHING
        RETURNING id;
    """

    inserted_rows = execute_values(
        cursor,
        insert_sql,
        candidates,
        template="(%s, %s, %s)",
        page_size=1000,
        fetch=True
    )

    return len(inserted_rows)


# ---------------------------------------------------------
# 3. Main parsing pipeline
# ---------------------------------------------------------

def main():

    connection = None

    source_rows_read = 0
    jobs_with_skills = 0
    total_fragments = 0
    inserted_candidates = 0

    candidate_batch = []

    print("\n========================================")
    print(" SENKU - SKILL CANDIDATE PARSER")
    print("========================================\n")

    try:

        # Connect to PostgreSQL.
        print("[1/5] Connecting to PostgreSQL...")

        connection = psycopg2.connect(get_database_url("SENKU_DSN"))

        # Use a named cursor to stream source rows instead of
        # loading the entire source table into memory.
        source_cursor = connection.cursor(
            name="senku_skill_source_cursor"
        )
        source_cursor.itersize = FETCH_BATCH_SIZE

        insert_cursor = connection.cursor()

        initial_candidate_count = get_initial_candidate_count(
            insert_cursor
        )

        print("      Database connection successful.")
        print(
            f"      Existing candidate rows: "
            f"{initial_candidate_count:,}"
        )

        # Read only non-empty source records.
        print("\n[2/5] Reading raw job skill records...")

        source_cursor.execute(
            f"""
            SELECT job_link, job_skills
            FROM {SCHEMA}.{SOURCE_TABLE}
            WHERE job_skills IS NOT NULL
              AND BTRIM(job_skills) <> ''
            ORDER BY job_link;
            """
        )

        print("      Source query executed.")

        # Process the source incrementally.
        print("\n[3/5] Splitting records into candidate phrases...")

        while True:

            source_rows = source_cursor.fetchmany(
                FETCH_BATCH_SIZE
            )

            if not source_rows:
                break

            for job_link, job_skills in source_rows:

                source_rows_read += 1
                jobs_with_skills += 1

                # Split strictly on commas.
                # Enumerate BEFORE filtering so phrase_index
                # preserves the original position.
                phrases = job_skills.split(",")

                for phrase_index, phrase in enumerate(
                    phrases,
                    start=1
                ):

                    raw_phrase = phrase.strip()

                    # Skip empty fragments without renumbering
                    # the remaining phrases.
                    if not raw_phrase:
                        continue

                    total_fragments += 1

                    candidate_batch.append(
                        (
                            job_link,
                            phrase_index,
                            raw_phrase
                        )
                    )

                    # Insert when the batch reaches its limit.
                    if len(candidate_batch) >= INSERT_BATCH_SIZE:

                        inserted_candidates += insert_candidate_batch(
                            insert_cursor,
                            candidate_batch
                        )

                        candidate_batch.clear()

            if source_rows_read % 5000 == 0:
                print(
                    f"      Processed {source_rows_read:,} "
                    f"source records..."
                )

        # Insert the remaining candidates.
        if candidate_batch:

            inserted_candidates += insert_candidate_batch(
                insert_cursor,
                candidate_batch
            )

            candidate_batch.clear()

        # Validate generated versus inserted/skipped candidates.
        print("\n[4/5] Validating parser results...")

        skipped_existing = (
            total_fragments - inserted_candidates
        )

        if inserted_candidates < 0 or skipped_existing < 0:
            raise RuntimeError(
                "Invalid insertion counts detected."
            )

        if (
            inserted_candidates + skipped_existing
            != total_fragments
        ):
            raise RuntimeError(
                "Candidate count validation failed."
            )

        insert_cursor.execute(
            f"""
            SELECT COUNT(*)
            FROM {SCHEMA}.{TARGET_TABLE};
            """
        )

        final_candidate_count = insert_cursor.fetchone()[0]

        expected_final_count = (
            initial_candidate_count + inserted_candidates
        )

        if final_candidate_count != expected_final_count:
            raise RuntimeError(
                "Final database row count does not match "
                "the expected count."
            )

        # Commit only after all validation passes.
        connection.commit()

        print("      Validation successful.")

        print("\n[5/5] Parsing completed successfully.")

        print("\n========================================")
        print(" PARSER EXECUTION SUMMARY")
        print("========================================")

        print(
            f"Source records read:       "
            f"{source_rows_read:,}"
        )

        print(
            f"Jobs with skill evidence:  "
            f"{jobs_with_skills:,}"
        )

        print(
            f"Candidate phrases parsed:  "
            f"{total_fragments:,}"
        )

        print(
            f"New candidates inserted:   "
            f"{inserted_candidates:,}"
        )

        print(
            f"Existing candidates skipped: "
            f"{skipped_existing:,}"
        )

        print(
            f"Final candidate table rows: "
            f"{final_candidate_count:,}"
        )

        print("========================================\n")

        print("Classification status remains: pending")
        print("Classification has NOT been performed.")

    except Exception as error:

        if connection is not None:
            connection.rollback()

        print("\nERROR: Skill candidate parsing failed.")
        print(f"Reason: {error}")
        print("Database transaction rolled back.")

        sys.exit(1)

    finally:

        if connection is not None:
            connection.close()


# ---------------------------------------------------------
# 4. Script entry point
# ---------------------------------------------------------

if __name__ == "__main__":
    main()
