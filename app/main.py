import logging

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from app.analysis_timing import analysis_timing, time_stage
from app.learning_routes import router as learning_router
from app.tutor_routes import router as tutor_router
from app.schemas.student import StudentRequest
from app.schemas.analysis import AnalysisResponse

from app.services.demand_service import get_skill_demand
from app.services.skill_gap_service import (
    match_student_skills,
    compare_skills_with_demand,
)
from app.services.roadmap_service import generate_roadmap
from app.services.explanation_service import generate_skill_explanation


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("senku")

app = FastAPI(
    title="SENKU API",
    description=(
        "Labor-market intelligence and "
        "personalized student skill-gap analysis."
    ),
    version="1.0.0",
)

app.include_router(learning_router)
app.include_router(tutor_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)

@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "application": "SENKU",
        "version": "1.0.0",
    }


@app.post(
    "/api/v1/analyze",
    response_model=AnalysisResponse,
)
def analyze_student(request: StudentRequest):
    """
    End-to-end SENKU analysis pipeline.

    Student input
        -> Skill normalization
        -> Market demand
        -> Skill-gap comparison
        -> Learning roadmap
        -> Grounded explanation
    """

    with analysis_timing():
        return _analyze_student(request)


def _analyze_student(request: StudentRequest):
    try:
        # --------------------------------------------------
        # STEP 1: Normalize and match student skills
        # --------------------------------------------------

        with time_stage("catalog_skill_matching"):
            student_result = match_student_skills(
                request.current_skills
            )

        normalized_student_skills = [
            item["normalized_skill"]
            for item in student_result["matched_skills"]
        ]

        # --------------------------------------------------
        # STEP 2: Retrieve role-specific market demand
        # --------------------------------------------------

        with time_stage("sql_market_demand"):
            demand_result = get_skill_demand(
                target_role_family=request.target_role_family,
                target_seniority=request.target_seniority,
                limit=30,
            )

        # --------------------------------------------------
        # STEP 3: Compare student skills with market demand
        # --------------------------------------------------

        with time_stage("skill_gap_analysis"):
            skill_gap_result = compare_skills_with_demand(
                student_matches=student_result,
                market_demand=demand_result,
            )

            skill_gap_result["student_skills"] = (
                normalized_student_skills
            )

        # --------------------------------------------------
        # STEP 4: Generate the top-five learning roadmap
        # --------------------------------------------------

        with time_stage("roadmap_generation"):
            roadmap_result = generate_roadmap(
                skill_gap_result
            )

        # --------------------------------------------------
        # STEP 5: Generate one grounded explanation
        # for the highest-priority missing skill
        # --------------------------------------------------

        explanation_result = None
        explanation_status = "not_required"

        if roadmap_result["items"]:

            first_roadmap_item = roadmap_result["items"][0]

            skill_name = first_roadmap_item["skill"]

            skill_gap_item = next(
                item
                for item in skill_gap_result["skills"]
                if item["normalized_skill"] == skill_name
            )

            demand_for_explanation = {
                "job_demand": skill_gap_item["job_demand"],
                "total_postings": skill_gap_item["total_postings"],
                "demand_percentage": (
                    skill_gap_item["demand_percentage"]
                ),
            }

            student_context = {
                "student_id": request.student_id,
                "current_skills": request.current_skills,
                "matched_skills": normalized_student_skills,
                "unmatched_skills": [
                    item["input_skill"]
                    for item in student_result["unmatched_skills"]
                ],
            }

            target_role = {
                "family": request.target_role_family,
                "seniority": request.target_seniority,
            }

            try:
                explanation_result = generate_skill_explanation(
                    student=student_context,
                    target_role=target_role,
                    skill_gap=skill_gap_item,
                    demand=demand_for_explanation,
                    top_k=5,
                )

                explanation_status = "generated"

            except Exception:
                # Explanation failure must not discard
                # successful market analysis and roadmap.
                # Provider and driver exceptions can contain sensitive data.
                logger.error("Grounded explanation generation failed")

                explanation_status = "unavailable"

        # --------------------------------------------------
        # STEP 6: Construct the unified response
        # --------------------------------------------------

        response_status = (
            "partial_success"
            if explanation_status == "unavailable"
            else "success"
        )

        return {
            "status": response_status,

            "student": {
                "student_id": request.student_id,
                "current_skills": request.current_skills,
                "matched_skills": (
                    student_result["matched_skills"]
                ),
                "unmatched_skills": (
                    student_result["unmatched_skills"]
                ),
            },

            "target_role": {
                "family": request.target_role_family,
                "seniority": request.target_seniority,
            },

            "market_demand": demand_result,

            "skill_gap_analysis": skill_gap_result,

            "roadmap": roadmap_result,

            "grounded_explanation": explanation_result,

            "explanation_status": explanation_status,

            "limitations": [
                (
                    "Student-declared skills are self-reported "
                    "and do not establish verified proficiency."
                ),
                (
                    "Demand percentages describe the selected "
                    "role-family and seniority cohort."
                ),
                (
                    "Demand percentages can overlap because "
                    "one job posting may mention multiple skills."
                ),
                (
                    "The Associate source label is not a guarantee "
                    "that every posting is an entry-level role."
                ),
                (
                    "Only the highest-priority missing skill "
                    "receives a grounded explanation in this MVP."
                ),
            ],
        }

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        # Driver exceptions can contain connection and query details.
        logger.error("SENKU analysis pipeline failed")

        raise HTTPException(
            status_code=500,
            detail="Analysis pipeline failed. Check the server logs.",
        ) from exc
