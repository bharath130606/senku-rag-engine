from app.schemas.analysis import AnalysisResponse

sample_response = {
    "status": "success",
    "student": {
        "student_id": "student_001",
        "current_skills": ["Python", "PostgreSQL"],
        "matched_skills": [
            {
                "input_skill": "Python",
                "normalized_skill": "Python",
                "classification": "TECHNICAL_SKILL",
                "match_status": "MATCHED",
            }
        ],
        "unmatched_skills": [
            {
                "input_skill": "Unknown Technology",
                "match_status": "UNMATCHED",
            }
        ],
    },
    "target_role": {
        "family": "AI_ML",
        "seniority": "Associate",
    },
    "market_demand": {
        "target_role_family": "AI_ML",
        "target_seniority": "Associate",
        "total_postings": 64,
        "skills": [
            {
                "normalized_skill": "Machine Learning",
                "classification": "TECHNICAL_CONCEPT",
                "job_demand": 54,
                "total_postings": 64,
                "demand_percentage": 84.38,
            }
        ],
    },
    "skill_gap_analysis": {
        "student_skills": ["Python"],
        "skills": [
            {
                "normalized_skill": "Machine Learning",
                "classification": "TECHNICAL_CONCEPT",
                "job_demand": 54,
                "total_postings": 64,
                "demand_percentage": 84.38,
                "student_status": "MISSING",
            }
        ],
        "unmatched_skills": [
            {
                "input_skill": "Unknown Technology",
                "match_status": "UNMATCHED",
            }
        ],
    },
    "roadmap": {
        "roadmap_version": 1.0,
        "target_role_family": "AI_ML",
        "target_seniority": "Associate",
        "student_skills": ["Python"],
        "selection_rule": "Top five missing skills by distinct job demand",
        "total_selected_gaps": 1,
        "items": [
            {
                "skill": "Machine Learning",
                "status": "NOT_STARTED",
                "priority": "P1",
                "sequence": 1,
                "job_demand": 54,
                "classification": "TECHNICAL_CONCEPT",
                "total_postings": 64,
                "demand_percentage": 84.38,
            }
        ],
    },
    "grounded_explanation": {
        "skill": "Machine Learning",
        "provider": "Google Gemini: gemini-3.5-flash-lite",
        "evidence_count": 1,
        "explanation": {
            "skill": "Machine Learning",
            "target_role": "AI_ML",
            "target_seniority": "Associate",
            "demand_summary": {
                "job_demand": 54,
                "total_postings": 64,
                "demand_percentage": 84.38,
            },
            "why_it_matters": "Machine Learning appears frequently in this role cohort.",
            "employer_expectations": [
                {
                    "expectation": "Machine learning fundamentals",
                    "explanation": "The retrieved job evidence supports this expectation.",
                    "evidence_ids": ["E1"],
                }
            ],
            "learning_direction": [
                {
                    "topic": "Model training",
                    "reason": "Relevant to the retrieved evidence.",
                    "evidence_ids": ["E1"],
                }
            ],
            "evidence_summary": [
                {
                    "evidence_id": "E1",
                    "relevance": "Relevant job description excerpt.",
                }
            ],
            "limitations": ["Evidence is based on retrieved job descriptions."],
        },
    },
    "explanation_status": "generated",
    "limitations": [
        "Student-declared skills are self-reported.",
        "Demand percentages can overlap across skills.",
    ],
}

validated = AnalysisResponse.model_validate(sample_response)

print("Complete nested response validation successful")
print("Top-level status:", validated.status)
print("Roadmap version:", validated.roadmap.roadmap_version)
print("Roadmap items:", len(validated.roadmap.items))
print("Explanation skill:", validated.grounded_explanation.skill)
print("Evidence count:", validated.grounded_explanation.evidence_count)

# Test the valid response when explanation generation is not required.
no_explanation_response = sample_response.copy()
no_explanation_response["grounded_explanation"] = None
no_explanation_response["explanation_status"] = "not_required"

validated_without_explanation = AnalysisResponse.model_validate(
    no_explanation_response
)

print("Nullable explanation validation successful")
print("Explanation:", validated_without_explanation.grounded_explanation)
print("Explanation status:", validated_without_explanation.explanation_status)
