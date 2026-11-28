import re

import psycopg

from app.database_config import get_database_url


def normalize_phrase(value: str) -> str:
    """
    Apply the same exact normalization rule used by
    the Block 3 student skill matching process:
    lowercase + whitespace collapse.
    """
    return re.sub(r"\s+", " ", value.strip().lower())


def match_student_skills(current_skills: list[str]) -> dict:
    """
    Match student-provided skills against accepted
    technical skills and technical concepts.

    No fuzzy matching or automatic synonym mapping.
    """

    cleaned_skills = []
    seen = set()

    for skill in current_skills:
        if not isinstance(skill, str):
            continue

        skill = skill.strip()

        if not skill:
            continue

        key = normalize_phrase(skill)

        if key not in seen:
            seen.add(key)
            cleaned_skills.append((skill, key))

    if not cleaned_skills:
        raise ValueError("At least one valid student skill is required.")

    query = """
        SELECT
            phrase_key,
            normalized_skill,
            classification
        FROM linkedin_2024.skill_phrase_catalog
        WHERE classification_status = 'accepted'
          AND classification IN (
              'TECHNICAL_SKILL',
              'TECHNICAL_CONCEPT'
          )
          AND phrase_key = ANY(%s);
    """

    lookup_keys = [key for _, key in cleaned_skills]

    with psycopg.connect(get_database_url()) as conn:
        with conn.cursor() as cur:
            cur.execute(query, (lookup_keys,))
            rows = cur.fetchall()

    catalog_matches = {
        row[0]: {
            "normalized_skill": row[1],
            "classification": row[2],
        }
        for row in rows
    }

    matched = []
    unmatched = []

    for original_skill, key in cleaned_skills:
        catalog_entry = catalog_matches.get(key)

        if catalog_entry:
            matched.append({
                "input_skill": original_skill,
                "normalized_skill": catalog_entry["normalized_skill"],
                "classification": catalog_entry["classification"],
                "match_status": "MATCHED",
            })
        else:
            unmatched.append({
                "input_skill": original_skill,
                "match_status": "UNMATCHED",
            })

    return {
        "matched_skills": matched,
        "unmatched_skills": unmatched,
        "total_input_skills": len(cleaned_skills),
        "total_matched": len(matched),
        "total_unmatched": len(unmatched),
    }


def compare_skills_with_demand(
    student_matches: dict,
    market_demand: dict,
) -> dict:
    """
    Compare matched student skills with role-specific
    market demand.

    ALREADY_HAVE means student-declared skill.
    It does not verify proficiency.
    """

    student_skill_keys = {
        normalize_phrase(item["normalized_skill"])
        for item in student_matches["matched_skills"]
    }

    gaps = []

    for item in market_demand["skills"]:
        skill_key = normalize_phrase(item["normalized_skill"])

        status = (
            "ALREADY_HAVE"
            if skill_key in student_skill_keys
            else "MISSING"
        )

        gaps.append({
            **item,
            "student_status": status,
        })

    return {
        "target_role_family": market_demand["target_role_family"],
        "target_seniority": market_demand["target_seniority"],
        "total_postings": market_demand["total_postings"],
        "skills": gaps,
        "unmatched_skills": student_matches["unmatched_skills"],
    }