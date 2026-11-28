"""Single-worker tutor coordination and sanitized timing."""

import asyncio
import logging
from dataclasses import dataclass
from time import perf_counter
from uuid import uuid4

from app.schemas.tutor import MODEL, TutorAnswer, TutorRequest, TutorStatus
from app.services.ollama_tutor import INFERENCE_DEADLINE, OllamaTutor, TutorError, inference_timeout
from app.services.tutor_prompt import PromptTooLarge, tutor_messages

logger = logging.getLogger("arizon.tutor.timing")


@dataclass
class TutorJob:
    task: asyncio.Task
    client_disconnected: bool = False


class TutorService:
    def __init__(self, ollama: OllamaTutor, deadline: float = INFERENCE_DEADLINE):
        self._ollama = ollama
        self._deadline = deadline
        self._job: TutorJob | None = None

    @property
    def busy(self) -> bool:
        return self._job is not None and not self._job.task.done()

    async def status(self) -> TutorStatus:
        try:
            model = await self._ollama.installed_model()
        except TutorError as error:
            return TutorStatus(status="offline" if error.code == "OLLAMA_OFFLINE" else "unavailable", busy=self.busy)
        if model is None:
            return TutorStatus(status="model_missing", model_installed=False, busy=self.busy)
        busy = self.busy
        mismatch = model.digest_mismatch
        return TutorStatus(
            status="unavailable" if mismatch else "busy" if busy else "ready",
            model_installed=True, busy=busy, digest=model.digest, size_bytes=model.size,
            model_digest_mismatch=True if mismatch else None,
        )

    def start(self, request: TutorRequest) -> TutorJob:
        if self.busy:
            raise TutorError(429, "TUTOR_BUSY", "The local tutor is still working on a request. Try again when it is available.")
        try:
            messages = tutor_messages(request)
        except (PromptTooLarge, UnicodeError):
            raise TutorError(
                422, "INVALID_REQUEST", "Shorten the question or remove unusual characters, then try again."
            ) from None
        # No await between the check and assignment. The worker owns the gate even
        # when the browser loses interest. Observe detached task exceptions.
        task = asyncio.create_task(self._run(request.mode, messages))
        task.add_done_callback(self._finish)
        self._job = TutorJob(task)
        return self._job

    async def _run(self, mode: str, messages: list[dict[str, str]]) -> TutorAnswer:
        request_id = uuid4().hex
        started = perf_counter()
        outcome = "internal_error"
        timing: dict = {}
        try:
            result = await asyncio.wait_for(self._ollama.generate(messages), self._deadline)
            timing = result.timing
            if result.finish_reason:
                timing["finish_reason"] = result.finish_reason
            outcome = "truncated" if result.truncated else "success"
            return TutorAnswer(
                answer=result.message.content, duration_ms=(perf_counter() - started) * 1000,
                request_id=request_id, finish_reason=result.finish_reason, truncated=result.truncated,
            )
        except asyncio.TimeoutError:
            outcome = "INFERENCE_TIMEOUT"
            raise inference_timeout() from None
        except TutorError as error:
            outcome = error.code
            raise
        except asyncio.CancelledError:
            outcome = "cancelled"
            raise
        finally:
            duration_ms = (perf_counter() - started) * 1000
            logger.info(
                "request_id=%s mode=%s provider=ollama model=%s outcome=%s duration_ms=%.3f client_disconnected=%s%s",
                request_id, mode, MODEL, outcome, duration_ms, bool(self._job and self._job.client_disconnected),
                "".join(f" {key}={value}" for key, value in timing.items()),
            )

    def _finish(self, task: asyncio.Task) -> None:
        if self._job and self._job.task is task:
            self._job = None
        if not task.cancelled():
            task.exception()
