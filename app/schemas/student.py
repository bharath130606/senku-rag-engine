from typing import Literal

from pydantic import BaseModel, Field


RoleFamily = Literal[
    "SOFTWARE",
    "DATA",
    "AI_ML",
    "CLOUD",
    "SECURITY",
    "QA",
    "ARCHITECTURE",
]

SeniorityLevel = Literal[
    "Associate",
    "Mid senior",
]


class StudentRequest(BaseModel):
    """
    Input received from the frontend for SENKU analysis.
    """

    student_id: str | None = None

    current_skills: list[str] = Field(
        min_length=1,
        description="Skills currently declared by the student.",
    )

    target_role_family: RoleFamily

    target_seniority: SeniorityLevel = "Associate"