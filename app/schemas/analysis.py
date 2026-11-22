
from typing import Literal

from pydantic import BaseModel

from app.schemas.student import RoleFamily, SeniorityLevel


# --------------------------------------------------
# Shared response models
# --------------------------------------------------

class TargetRoleResponse(BaseModel):
    family: RoleFamily
    seniority: SeniorityLevel


class UnmatchedSkillResponse(BaseModel):
    input_skill: str
    match_status: Literal["UNMATCHED"]


# --------------------------------------------------
# Student skill matching
# --------------------------------------------------

class MatchedSkillResponse(BaseModel):
    input_skill: str
    normalized_skill: str
    classification: Literal[
        "TECHNICAL_SKILL",
        "TECHNICAL_CONCEPT",
    ]
    match_status: Literal["MATCHED"]


class StudentProfileResponse(BaseModel):
    student_id: str | None = None
    current_skills: list[str]
    matched_skills: list[MatchedSkillResponse]
    unmatched_skills: list[UnmatchedSkillResponse]


# --------------------------------------------------
# Labor-market demand
# --------------------------------------------------

class DemandSkillResponse(BaseModel):
    normalized_skill: str
    classification: Literal[
        "TECHNICAL_SKILL",
        "TECHNICAL_CONCEPT",
    ]
    job_demand: int
    total_postings: int
    demand_percentage: float


class MarketDemandResponse(BaseModel):
    target_role_family: RoleFamily
    target_seniority: SeniorityLevel
    total_postings: int
    skills: list[DemandSkillResponse]


# --------------------------------------------------
# Student skill-gap analysis
# --------------------------------------------------

class SkillGapItemResponse(BaseModel):
    normalized_skill: str
    classification: Literal[
        "TECHNICAL_SKILL",
        "TECHNICAL_CONCEPT",
    ]
    job_demand: int
    total_postings: int
    demand_percentage: float
    student_status: Literal["ALREADY_HAVE", "MISSING"]


class SkillGapAnalysisResponse(BaseModel):
    student_skills: list[str]
    skills: list[SkillGapItemResponse]
    unmatched_skills: list[UnmatchedSkillResponse]


# --------------------------------------------------
# Learning roadmap
# --------------------------------------------------

class RoadmapItemResponse(BaseModel):
    skill: str
    status: Literal["NOT_STARTED"]
    priority: Literal["P1", "P2"]
    sequence: int
    job_demand: int
    classification: Literal[
        "TECHNICAL_SKILL",
        "TECHNICAL_CONCEPT",
    ]
    total_postings: int
    demand_percentage: float


class RoadmapResponse(BaseModel):
    roadmap_version: float
    target_role_family: RoleFamily
    target_seniority: SeniorityLevel
    student_skills: list[str]
    selection_rule: str
    total_selected_gaps: int
    items: list[RoadmapItemResponse]


# --------------------------------------------------
# Grounded explanation
# --------------------------------------------------

class ExplanationDemandResponse(BaseModel):
    job_demand: int
    total_postings: int
    demand_percentage: float


class EmployerExpectationResponse(BaseModel):
    expectation: str
    explanation: str
    evidence_ids: list[str]


class LearningDirectionResponse(BaseModel):
    topic: str
    reason: str
    evidence_ids: list[str]


class EvidenceSummaryResponse(BaseModel):
    evidence_id: str
    relevance: str


class GroundedExplanationContentResponse(BaseModel):
    skill: str
    target_role: str
    target_seniority: str
    demand_summary: ExplanationDemandResponse
    why_it_matters: str
    employer_expectations: list[EmployerExpectationResponse]
    learning_direction: list[LearningDirectionResponse]
    evidence_summary: list[EvidenceSummaryResponse]
    limitations: list[str]


class GroundedExplanationResponse(BaseModel):
    skill: str
    provider: str
    evidence_count: int
    explanation: GroundedExplanationContentResponse


# --------------------------------------------------
# Complete API response
# --------------------------------------------------

class AnalysisResponse(BaseModel):
    status: Literal["success", "partial_success"]

    student: StudentProfileResponse
    target_role: TargetRoleResponse

    market_demand: MarketDemandResponse
    skill_gap_analysis: SkillGapAnalysisResponse
    roadmap: RoadmapResponse

    grounded_explanation: GroundedExplanationResponse | None
    explanation_status: Literal[
        "generated",
        "unavailable",
        "not_required",
    ]

    limitations: list[str]
