
from pathlib import Path
import sys

import psycopg2
from psycopg2 import sql

# Support direct execution from the scripts directory.
if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database_config import get_database_url

# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data" / "processed" / "senku_linkedin"

FILES = {
    "job_postings": DATA_DIR.parent / "senku_target_role_audit"
                    / "matched_target_postings.csv",
    "job_skills": DATA_DIR / "target_job_skills.csv",
    "job_summaries": DATA_DIR / "target_job_summaries.csv",
}

SCHEMA = "linkedin_2024"

# --------------------------------------------------
# TABLE DEFINITIONS
# --------------------------------------------------

CREATE_TABLES = """
CREATE TABLE IF NOT EXISTS linkedin_2024.job_postings (
    job_link TEXT PRIMARY KEY,
    job_title TEXT,
    company TEXT,
    job_location TEXT,
    job_level TEXT,
    job_type TEXT,
    first_seen TEXT,
    family TEXT
);

CREATE TABLE IF NOT EXISTS linkedin_2024.job_skills (
    job_link TEXT PRIMARY KEY
        REFERENCES linkedin_2024.job_postings(job_link),
    job_skills TEXT
);

CREATE TABLE IF NOT EXISTS linkedin_2024.job_summaries (
    job_link TEXT PRIMARY KEY
        REFERENCES linkedin_2024.job_postings(job_link),
    job_summary TEXT
);

CREATE INDEX IF NOT EXISTS idx_linkedin_family
ON linkedin_2024.job_postings(family);

CREATE INDEX IF NOT EXISTS idx_linkedin_job_level
ON linkedin_2024.job_postings(job_level);

CREATE INDEX IF NOT EXISTS idx_linkedin_job_title
ON linkedin_2024.job_postings(job_title);
"""

TABLE_COLUMNS = {
    "job_postings": [
        "job_link",
        "job_title",
        "company",
        "job_location",
        "first_seen",
        "job_level",
        "job_type",
        "family",
    ],
    "job_skills": [
        "job_link",
        "job_skills",
    ],
    "job_summaries": [
        "job_link",
        "job_summary",
    ],
}

# --------------------------------------------------
# IMPORT FUNCTION
# --------------------------------------------------

def import_csv(cursor, table_name, csv_path):
    columns = TABLE_COLUMNS[table_name]

    copy_statement = sql.SQL(
        """
        COPY {}.{} ({})
        FROM STDIN
        WITH (FORMAT CSV, HEADER TRUE, NULL '')
        """
    ).format(
        sql.Identifier(SCHEMA),
        sql.Identifier(table_name),
        sql.SQL(", ").join(
            sql.Identifier(column) for column in columns
        ),
    )

    print(f"\nImporting {table_name}...")

    with open(csv_path, "r", encoding="utf-8", newline="") as file:
        cursor.copy_expert(copy_statement.as_string(cursor), file)

    cursor.execute(
        sql.SQL("SELECT COUNT(*) FROM {}.{}").format(
            sql.Identifier(SCHEMA),
            sql.Identifier(table_name),
        )
    )

    count = cursor.fetchone()[0]

    print(f"Imported rows: {count:,}")

    return count

# --------------------------------------------------
# MAIN TRANSACTION
# --------------------------------------------------

EXPECTED = {
    "job_postings": 31248,
    "job_skills": 30068,
    "job_summaries": 30088,
}


def main():
    print("\n=== SENKU LINKEDIN IMPORT ===")

    for table, path in FILES.items():
        if not path.exists():
            raise FileNotFoundError(
                f"Missing input file for {table}: {path}"
            )

        print(f"Found {table}: {path}")

    conn = None

    try:
        conn = psycopg2.connect(get_database_url("SENKU_DATABASE_URL"))
        conn.autocommit = False

        with conn.cursor() as cursor:

            # 1. Create isolated schema.
            cursor.execute(
                sql.SQL("CREATE SCHEMA IF NOT EXISTS {}").format(
                    sql.Identifier(SCHEMA)
                )
            )

            # 2. Create tables and indexes.
            cursor.execute(CREATE_TABLES)

            # 3. Clear only these three destination tables.
            # All three are in the new isolated schema.
            cursor.execute("""
                TRUNCATE TABLE
                    linkedin_2024.job_skills,
                    linkedin_2024.job_summaries,
                    linkedin_2024.job_postings;
            """)

            # 4. Import postings first because the other tables
            # reference job_postings.job_link.
            results = {}

            for table in [
                "job_postings",
                "job_skills",
                "job_summaries",
            ]:
                results[table] = import_csv(
                    cursor,
                    table,
                    FILES[table],
                )

            # 5. Validate expected counts.
            print("\n=== ROW COUNT VALIDATION ===")

            for table, expected in EXPECTED.items():
                actual = results[table]

                status = "PASS" if actual == expected else "FAIL"

                print(
                    f"{table}: expected={expected:,}, "
                    f"actual={actual:,} [{status}]"
                )

                if actual != expected:
                    raise ValueError(
                        f"Row count mismatch in {table}"
                    )

            # 6. Validate relationships.
            cursor.execute("""
                SELECT COUNT(*)
                FROM linkedin_2024.job_postings p
                INNER JOIN linkedin_2024.job_skills s
                    ON p.job_link = s.job_link
                INNER JOIN linkedin_2024.job_summaries d
                    ON p.job_link = d.job_link;
            """)

            both = cursor.fetchone()[0]

            cursor.execute("""
                SELECT COUNT(*)
                FROM linkedin_2024.job_postings p
                LEFT JOIN linkedin_2024.job_skills s
                    ON p.job_link = s.job_link
                LEFT JOIN linkedin_2024.job_summaries d
                    ON p.job_link = d.job_link
                WHERE s.job_link IS NULL
                  AND d.job_link IS NULL;
            """)

            neither = cursor.fetchone()[0]

            cursor.execute("""
                SELECT COUNT(*)
                FROM linkedin_2024.job_postings p
                LEFT JOIN linkedin_2024.job_skills s
                    ON p.job_link = s.job_link
                LEFT JOIN linkedin_2024.job_summaries d
                    ON p.job_link = d.job_link
                WHERE s.job_link IS NULL
                  AND d.job_link IS NOT NULL;
            """)

            summaries_only = cursor.fetchone()[0]

            cursor.execute("""
                SELECT COUNT(*)
                FROM linkedin_2024.job_postings p
                LEFT JOIN linkedin_2024.job_skills s
                    ON p.job_link = s.job_link
                LEFT JOIN linkedin_2024.job_summaries d
                    ON p.job_link = d.job_link
                WHERE s.job_link IS NOT NULL
                  AND d.job_link IS NULL;
            """)

            skills_only = cursor.fetchone()[0]

            print("\n=== JOIN VALIDATION ===")
            print(f"Both skills and summaries: {both:,}")
            print(f"Skills only: {skills_only:,}")
            print(f"Summaries only: {summaries_only:,}")
            print(f"Neither: {neither:,}")

            if (
                both != 30068
                or skills_only != 0
                or summaries_only != 20
                or neither != 1160
            ):
                raise ValueError("Join coverage does not match expected results")

            # 7. Verify family and level totals.
            print("\n=== FAMILY COUNTS ===")
            cursor.execute("""
                SELECT family, COUNT(*)
                FROM linkedin_2024.job_postings
                GROUP BY family
                ORDER BY family;
            """)

            for family, count in cursor.fetchall():
                print(f"{family}: {count:,}")

            print("\n=== JOB LEVEL COUNTS ===")
            cursor.execute("""
                SELECT job_level, COUNT(*)
                FROM linkedin_2024.job_postings
                GROUP BY job_level
                ORDER BY job_level;
            """)

            for level, count in cursor.fetchall():
                print(f"{level}: {count:,}")

            # 8. Verify table names.
            cursor.execute("""
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'linkedin_2024'
                ORDER BY table_name;
            """)

            print("\n=== CREATED TABLES ===")
            for (table_name,) in cursor.fetchall():
                print(table_name)

        # Commit only after all validations succeed.
        conn.commit()

        print("\n" + "=" * 55)
        print("SUCCESS: SENKU LINKEDIN DATA IMPORT COMPLETED")
        print("=" * 55)

    except Exception as error:
        if conn is not None:
            conn.rollback()

        print("\nIMPORT FAILED.")
        print("Transaction rolled back.")
        print("Error:", error)
        sys.exit(1)

    finally:
        if conn is not None:
            conn.close()


if __name__ == "__main__":
    main()
