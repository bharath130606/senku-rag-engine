def generate_roadmap(skill_gap_result: dict) -> dict:
    """
    Generate a top-five learning roadmap from
    the role-specific skill-gap comparison.

    Missing skills are ranked by distinct job demand.
    """

    missing_skills = [
        skill
        for skill in skill_gap_result["skills"]
        if skill["student_status"] == "MISSING"
    ]

    missing_skills.sort(
        key=lambda skill: (
            -skill["job_demand"],
            skill["normalized_skill"].lower(),
        )
    )

    selected_skills = missing_skills[:5]

    roadmap_items = []

    for index, skill in enumerate(selected_skills, start=1):
        roadmap_items.append({
            "skill": skill["normalized_skill"],
            "status": "NOT_STARTED",
            "priority": "P1" if index <= 3 else "P2",
            "sequence": index,
            "job_demand": skill["job_demand"],
            "classification": skill["classification"],
            "total_postings": skill["total_postings"],
            "demand_percentage": skill["demand_percentage"],
        })

    return {
        "roadmap_version": "1.0",
        "target_role_family": skill_gap_result["target_role_family"],
        "target_seniority": skill_gap_result["target_seniority"],
        "student_skills": skill_gap_result.get(
            "student_skills", []
        ),
        "selection_rule": (
            "Top five missing skills ranked by "
            "distinct job demand."
        ),
        "total_selected_gaps": len(roadmap_items),
        "items": roadmap_items,
    }