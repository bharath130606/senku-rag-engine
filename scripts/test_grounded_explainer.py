"""SENKU Block 4.3 acceptance test: Machine Learning / AI_ML Associate."""

import json

from grounded_explainer import (
    build_payload,
    generate_explanation,
    retrieve_unique_job_evidence,
)


def main():
    student = {
        "student_id": "student_001",
        "current_skills": ["Python", "PostgreSQL", "PyTorch", "Git", "Docker"],
    }
    role = {"family": "AI_ML", "seniority": "Associate"}
    gap = {
        "skill": "Machine Learning",
        "classification": "TECHNICAL_CONCEPT",
        "status": "MISSING",
        "priority": "P1",
    }
    demand = {"job_demand": 54, "total_postings": 64, "demand_percentage": 84.38}

    print("SENKU Block 4.3 — Groq grounded explanation acceptance test")
    print("Target: AI_ML / Associate")
    print("Skill: Machine Learning")
    print("Demand: 54 / 64 = 84.38%\n")

    evidence = retrieve_unique_job_evidence("Machine Learning", "AI_ML", "Associate", 5)
    if len(evidence) != 5 or len({e["job_link"] for e in evidence}) != 5:
        raise AssertionError("Expected five evidence chunks from five distinct jobs.")

    print("Retrieved five distinct evidence jobs:")
    for item in evidence:
        print(f"  {item['evidence_id']} | {item['similarity']:.4f} | {item['job_link']}")

    payload = build_payload(student, role, gap, demand, evidence)
    print("\nCalling Groq with configured model fallback...")
    result, model_used = generate_explanation(payload)

    assert result["demand_summary"] == demand
    print(f"\nPASS — validated JSON returned by {model_used}")
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
