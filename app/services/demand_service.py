import psycopg

from app.database_config import get_database_url


def get_skill_demand(
    target_role_family: str,
    target_seniority: str,
    limit: int = 30,
) -> dict:
    """
    Retrieve technical skill and concept demand
    for a selected role-family and seniority cohort.
    """

    query = """
        WITH cohort AS (
            SELECT job_link
            FROM linkedin_2024.job_postings
            WHERE family = %s
              AND job_level = %s
        ),
        cohort_size AS (
            SELECT COUNT(*) AS total_postings
            FROM cohort
        ),
        skill_demand AS (
            SELECT
                c.normalized_skill,
                c.classification,
                COUNT(DISTINCT c.job_link) AS job_demand
            FROM linkedin_2024.canonical_job_skills c
            INNER JOIN cohort p
                ON p.job_link = c.job_link
            WHERE c.classification IN (
                'TECHNICAL_SKILL',
                'TECHNICAL_CONCEPT'
            )
            GROUP BY
                c.normalized_skill,
                c.classification
        )
        SELECT
            d.normalized_skill,
            d.classification,
            d.job_demand,
            s.total_postings,
            ROUND(
                100.0 * d.job_demand
                / NULLIF(s.total_postings, 0),
                2
            ) AS demand_percentage
        FROM skill_demand d
        CROSS JOIN cohort_size s
        ORDER BY
            d.job_demand DESC,
            d.normalized_skill
        LIMIT %s;
    """

    with psycopg.connect(get_database_url()) as conn:
        with conn.cursor() as cur:
            cur.execute(
                query,
                (target_role_family, target_seniority, limit),
            )

            rows = cur.fetchall()

            cur.execute(
                """
                SELECT COUNT(*)
                FROM linkedin_2024.job_postings
                WHERE family = %s
                  AND job_level = %s;
                """,
                (target_role_family, target_seniority),
            )

            total_postings = cur.fetchone()[0]

    skills = [
        {
            "normalized_skill": row[0],
            "classification": row[1],
            "job_demand": row[2],
            "total_postings": row[3],
            "demand_percentage": float(row[4]),
        }
        for row in rows
    ]

    return {
        "target_role_family": target_role_family,
        "target_seniority": target_seniority,
        "total_postings": total_postings,
        "skills": skills,
    }