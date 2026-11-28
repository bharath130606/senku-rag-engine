"""Bounded wire contracts for the two local tutoring modes."""

from typing import Annotated, Literal

from pydantic import Field, StringConstraints, model_validator
from typing_extensions import Self

from app.schemas.syllabus import Identifier, StrictModel, bounded_text

MODEL = "qwen2.5:7b"
Mode = Literal["course", "general"]


class TutorContext(StrictModel):
    # Custom course keys include JSON-escaped subject and goal text.
    course_id: bounded_text(4100)
    course_title: bounded_text(200)
    course_origin: Literal["roadmap", "custom"]
    topic_id: Identifier
    topic_title: bounded_text(200)
    learning_objective: bounded_text(700)
    takeaways: list[bounded_text(700)] = Field(min_length=2, max_length=3)


class TutorMessage(StrictModel):
    role: Literal["user", "assistant"]
    content: bounded_text(2000)


class TutorRequest(StrictModel):
    mode: Mode
    question: bounded_text(1500)
    context: TutorContext | None = None
    history: list[TutorMessage] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def validate_conversation(self) -> Self:
        if self.mode == "course" and self.context is None:
            raise ValueError("Select a course topic.")
        if self.mode == "general" and "context" in self.model_fields_set:
            raise ValueError("General tutoring does not accept course context.")
        roles = [message.role for message in self.history]
        if len(roles) % 2 or roles != ["user", "assistant"] * (len(roles) // 2):
            raise ValueError("Send complete, ordered conversation turns.")
        if sum(len(message.content) for message in self.history) > 2000:
            raise ValueError("Shorten the conversation history.")
        return self


StatusState = Literal["ready", "offline", "model_missing", "busy", "unavailable"]
Digest = Annotated[str, StringConstraints(pattern=r"^(sha256:)?[0-9a-fA-F]{12,64}$")]


class TutorStatus(StrictModel):
    status: StatusState
    provider: Literal["ollama"] = "ollama"
    model: Literal["qwen2.5:7b"] = MODEL
    local_only: Literal[True] = True
    model_installed: bool | None = None
    busy: bool
    digest: Digest | None = None
    size_bytes: int | None = None
    model_digest_mismatch: Literal[True] | None = None


FinishReason = Literal["stop", "length"]


class TutorAnswer(StrictModel):
    status: Literal["success"] = "success"
    provider: Literal["ollama"] = "ollama"
    model: Literal["qwen2.5:7b"] = MODEL
    answer: bounded_text(8192)
    duration_ms: float = Field(ge=0, allow_inf_nan=False)
    request_id: str
    finish_reason: FinishReason | None = None
    truncated: bool
