"""Build one curriculum from a validated catalog skill and bounded job evidence."""
import json
import logging
from contextlib import contextmanager
from pathlib import Path
from time import perf_counter
from uuid import uuid4

import psycopg
from pydantic import ValidationError

from app.database_config import get_database_url
from app.schemas.syllabus import Course, Curriculum, Evidence, Syllabus, SyllabusRequest
from app.services.skill_gap_service import normalize_phrase
from scripts.grounded_explainer import ModelFallbackError, generate_structured, retrieve_unique_job_evidence


logger = logging.getLogger("arizon.syllabus.timing")
PROMPT = Path(__file__).resolve().parents[2] / "prompts" / "learning_syllabus.txt"


class SyllabusError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code


def resolve_canonical(skill: str) -> str:
    with psycopg.connect(get_database_url()) as conn:
        conn.read_only = True
        with conn.cursor() as cur:
            cur.execute(
                r"""SELECT normalized_skill FROM linkedin_2024.skill_phrase_catalog
                    WHERE classification_status = 'accepted'
                      AND classification IN ('TECHNICAL_SKILL', 'TECHNICAL_CONCEPT')
                      AND lower(trim(regexp_replace(normalized_skill, '\s+', ' ', 'g'))) = %s
                    ORDER BY normalized_skill LIMIT 1""",
                (normalize_phrase(skill),),
            )
            row = cur.fetchone()
    if row is None:
        raise SyllabusError(404, "unknown_skill", "This skill is unavailable in the accepted catalog.")
    return row[0]


def generate_syllabus(request: SyllabusRequest) -> Syllabus:
    request_id = uuid4().hex

    @contextmanager
    def stage(name, *, attempt=None):
        start = perf_counter()
        status = "failed"
        try:
            yield
            status = "completed"
        finally:
            logger.info("syllabus_timing request_id=%s stage=%s status=%s duration_ms=%.3f attempt=%s",
                        request_id, name, status, (perf_counter() - start) * 1000, attempt or "-")

    with stage("total_syllabus"):
        try:
            with stage("catalog_validation"):
                name = resolve_canonical(request.skill_name)
                course = Course(skill_name=name, skill_key=normalize_phrase(name),
                                target_role_family=request.target_role_family,
                                target_seniority=request.target_seniority)
            with stage("evidence_retrieval"):
                rows = retrieve_unique_job_evidence(name, course.target_role_family,
                                                    course.target_seniority, top_k=5, course_skill=name)
                rows = [r for r in rows[:5] if r["chunk_text"].strip()
                        and r["family"] == course.target_role_family and r["job_level"] == course.target_seniority]
                if not rows:
                    raise SyllabusError(422, "insufficient_evidence",
                                        "There is insufficient job evidence for this skill and target.")
                evidence = [Evidence(**{k: row[k] for k in Evidence.model_fields}) for row in rows]
        except SyllabusError:
            raise
        except Exception:
            raise SyllabusError(503, "retrieval_unavailable", "The skill catalog or job evidence is unavailable.") from None

        context = {
            "course": course.model_dump(),
            "untrusted_job_excerpts": [
                {"id": r["evidence_id"], "text": r["chunk_text"].strip()[:1000]} for r in rows
            ],
        }

        invalid_output = False

        def decode(content: str) -> Syllabus:
            nonlocal invalid_output
            if len(content) > 80_000:
                invalid_output = True
                raise ValueError("Curriculum payload too large")
            try:
                curriculum = Curriculum.model_validate_json(content)
                for topic in curriculum.topics:
                    topic.id = f"topic-{topic.sequence:02d}"
                for index, question in enumerate(curriculum.checkpoint_quiz, 1):
                    question.id = f"question-{index:02d}"
                return Syllabus(**curriculum.model_dump(), schema_version=1, course=course, evidence=evidence)
            except ValidationError:
                invalid_output = True
                raise ValueError("Invalid curriculum structure or references") from None

        try:
            result, _ = generate_structured(PROMPT.read_text(encoding="utf-8"),
                                            json.dumps(context, ensure_ascii=False), decode, stage)
            return result
        except ModelFallbackError:
            if invalid_output:
                raise SyllabusError(502, "invalid_syllabus", "The generated syllabus failed validation. You can retry.") from None
            raise SyllabusError(503, "generation_failed",
                                "A validated syllabus could not be generated. You can retry.") from None
