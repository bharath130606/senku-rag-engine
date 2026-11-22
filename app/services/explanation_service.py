from scripts.grounded_explainer import (
    retrieve_unique_job_evidence,
    build_payload,
    generate_explanation,
)


def generate_skill_explanation(
    student: dict,
    target_role: dict,
    skill_gap: dict,
    demand: dict,
    top_k: int = 5,
) -> dict:
    """
    Generate an evidence-grounded explanation for one
    missing skill using the existing Block 4 pipeline.
    """

    if skill_gap.get("student_status") != "MISSING":
        raise ValueError(
            "Explanations can only be generated for missing skills."
        )

    skill_name = skill_gap["normalized_skill"]

    # 1. Retrieve evidence from the existing RAG pipeline.
    evidence = retrieve_unique_job_evidence(
        query=skill_name,
        family=target_role["family"],
        level=target_role["seniority"],
        top_k=top_k,
    )

    if not evidence:
        raise RuntimeError(
            f"No job evidence retrieved for skill: {skill_name}"
        )

    # 2. Construct the existing Block 4 payload.
    payload = build_payload(
        student=student,
        target_role=target_role,
        skill_gap={"skill": skill_name},
        demand=demand,
        evidence=evidence,
    )

    # 3. Generate and validate using existing provider fallback.
    explanation, provider = generate_explanation(payload)

    # 4. Return the validated explanation and provenance.
    return {
        "skill": skill_name,
        "provider": provider,
        "evidence_count": len(evidence),
        "explanation": explanation,
    }