"""Version 1 of the browser-cached learning contract."""
import re
from typing import Annotated, Literal
from typing_extensions import Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.schemas.student import RoleFamily, SeniorityLevel


def bounded_text(limit: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=limit)]


SkillName = bounded_text(120)
Identifier = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,48}$")]
Title = bounded_text(160)
Sentence = bounded_text(700)
Query = bounded_text(240)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class SyllabusRequest(StrictModel):
    skill_name: SkillName
    target_role_family: RoleFamily
    target_seniority: SeniorityLevel


class Course(SyllabusRequest):
    skill_key: SkillName


class LearningTopic(StrictModel):
    id: Identifier
    sequence: int = Field(ge=1, le=15)
    title: Title
    learning_objective: Sentence
    youtube_search_query: Query
    takeaways: list[Sentence] = Field(min_length=2, max_length=3)

    @field_validator("youtube_search_query")
    @classmethod
    def search_terms_only(cls, value: str) -> str:
        if re.search(r"(?:[a-z][a-z0-9+.-]*://|\bwww\.)", value, re.I):
            raise ValueError("Provide search terms")
        return value


class Topic(LearningTopic):
    evidence_ids: list[Identifier] = Field(max_length=5)


class Question(StrictModel):
    id: Identifier
    question: Sentence
    options: list[Query] = Field(min_length=4, max_length=4)
    correct_option_index: int = Field(ge=0, le=3)
    explanation: Sentence

    @model_validator(mode="after")
    def distinct_options(self) -> Self:
        if len({" ".join(s.lower().split()) for s in self.options}) != 4:
            raise ValueError("Options must be distinct")
        return self


class Evidence(StrictModel):
    evidence_id: Identifier
    job_link: bounded_text(2048)
    chunk_index: int = Field(ge=0)


class LearningCurriculum(StrictModel):
    topics: list[LearningTopic] = Field(min_length=10, max_length=15)
    checkpoint_quiz: list[Question] = Field(min_length=3, max_length=3)

    @model_validator(mode="after")
    def ordered_unique_items(self) -> Self:
        count = len(self.topics)
        if [t.sequence for t in self.topics] != list(range(1, count + 1)):
            raise ValueError("Invalid topic sequence")
        if len({t.id for t in self.topics}) != count or len(
            {" ".join(t.title.lower().split()) for t in self.topics}
        ) != count:
            raise ValueError("Duplicate topic")
        if len({q.id for q in self.checkpoint_quiz}) != 3:
            raise ValueError("Duplicate question ID")
        return self


class Curriculum(LearningCurriculum):
    topics: list[Topic] = Field(min_length=10, max_length=15)


class Syllabus(Curriculum):
    schema_version: Literal[1]
    course: Course
    evidence: list[Evidence] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def grounded_references(self) -> Self:
        sources = {e.evidence_id for e in self.evidence}
        cited = {ref for topic in self.topics for ref in topic.evidence_ids}
        if len(sources) != len(self.evidence) or not cited or not cited <= sources:
            raise ValueError("Invalid market evidence references")
        return self
