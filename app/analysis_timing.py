"""Request-scoped latency logs for the backend analysis handler.

The total includes all stage timings. Individual stages do not overlap.
Provider generation and response validation carry the same attempt number.
Skipped records mark stages never entered by the request and carry zero time.
"""

import logging
from contextlib import contextmanager
from contextvars import ContextVar
from time import perf_counter
from uuid import uuid4


logger = logging.getLogger("senku.timing")

_STAGES = (
    "catalog_skill_matching",
    "sql_market_demand",
    "skill_gap_analysis",
    "roadmap_generation",
    "embedding_model_initialization",
    "query_embedding_generation",
    "pgvector_evidence_retrieval",
    "gemini_generation",
    "groq_generation",
    "schema_evidence_validation",
)

_current_timing: ContextVar[tuple[str, set[str]] | None] = ContextVar(
    "analysis_timing", default=None
)


def _log_timing(
    request_id: str, stage: str, status: str, duration_ms: float,
    attempt: int | None = None,
) -> None:
    logger.info(
        "analysis_timing request_id=%s stage=%s status=%s duration_ms=%.3f attempt=%s",
        request_id, stage, status, duration_ms, attempt if attempt is not None else "-",
    )


@contextmanager
def analysis_timing():
    """Time the whole handler, including all measured stages and other handler work."""
    started = perf_counter()
    request_id = uuid4().hex
    entered: set[str] = set()
    token = _current_timing.set((request_id, entered))
    status = "failed"
    try:
        yield
        status = "completed"
    finally:
        duration_ms = (perf_counter() - started) * 1000
        _current_timing.reset(token)
        for stage in _STAGES:
            if stage not in entered:
                _log_timing(request_id, stage, "skipped", 0.0)
        _log_timing(request_id, "total_analysis", status, duration_ms)


@contextmanager
def time_stage(stage: str, *, attempt: int | None = None):
    """Record a stage only within an analysis request, even if it raises."""
    timing = _current_timing.get()
    if timing is None:
        yield
        return

    request_id, entered = timing
    entered.add(stage)
    started = perf_counter()
    status = "failed"
    try:
        yield
        status = "completed"
    finally:
        duration_ms = (perf_counter() - started) * 1000
        _log_timing(request_id, stage, status, duration_ms, attempt)
