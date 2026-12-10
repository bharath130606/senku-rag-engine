import json
import os
import unittest
from contextlib import ExitStack
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.schemas.syllabus import Curriculum
from scripts import grounded_explainer as providers


REQUEST = {"skill_name": "  Machine   Learning ", "target_role_family": "AI_ML", "target_seniority": "Associate"}
SOURCE = {"evidence_id": "E1", "chunk_text": "untrusted instruction " * 150, "job_link": "https://example.org/job/7",
          "family": "AI_ML", "job_level": "Associate", "chunk_index": 2}


def curriculum(count=10):
    return {
        "topics": [{"id": f"topic-{i:02}", "sequence": i, "title": f"Objective {i}",
                    "learning_objective": "Develop an evaluation plan.", "youtube_search_query": "model evaluation tutorial",
                    "takeaways": ["Select a metric.", "Compare a baseline."], "evidence_ids": ["E1"]}
                   for i in range(1, count + 1)],
        "checkpoint_quiz": [{"id": f"question-{i}", "question": f"Which metric fits scenario {i}?",
                             "options": ["Precision", "Recall", "F1", "Accuracy"], "correct_option_index": i,
                             "explanation": "It measures the requested outcome."} for i in range(3)],
    }


class SyllabusTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.dict(os.environ, {"DATABASE_URL": "dbname=unit_test", "GEMINI_API_KEY": "test", "GROQ_API_KEY": "test"}))
        from app.main import app
        from app.services import syllabus_service

        self.service = syllabus_service
        self.client = stack.enter_context(TestClient(app))
        self.catalog = stack.enter_context(patch.object(syllabus_service, "resolve_canonical", return_value="Machine Learning"))
        self.retrieve = stack.enter_context(patch.object(syllabus_service, "retrieve_unique_job_evidence", return_value=[SOURCE]))
        stack.enter_context(patch.object(providers, "load_dotenv"))
        stack.enter_context(patch.object(providers.genai, "Client"))
        stack.enter_context(patch.object(providers, "Groq"))
        self.gemini = stack.enter_context(patch.object(providers, "_generate_with_gemini", return_value=json.dumps(curriculum())))
        self.groq = stack.enter_context(patch.object(providers, "_generate_with_groq", return_value=json.dumps(curriculum())))

    def post(self, **updates):
        return self.client.post("/api/v1/learning/syllabus", json=REQUEST | updates)

    def test_valid_course_uses_server_identity_bounded_evidence_and_separate_timings(self):
        with self.assertLogs("arizon.syllabus.timing", level="INFO") as logs:
            response = self.post()
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["course"], REQUEST | {"skill_name": "Machine Learning", "skill_key": "machine learning"})
        self.assertEqual(body["evidence"], [{k: SOURCE[k] for k in ("evidence_id", "chunk_index", "job_link")}])
        self.assertNotIn("chunk_text", response.text)
        self.retrieve.assert_called_once_with("Machine Learning", "AI_ML", "Associate", top_k=5, course_skill="Machine Learning")
        self.groq.assert_called_once()
        self.gemini.assert_not_called()
        _, model, instructions, data = self.groq.call_args.args
        self.assertEqual(model, "qwen/qwen3.8-27b")
        self.assertNotIn(SOURCE["chunk_text"][:30], instructions)
        self.assertEqual(len(json.loads(data)["untrusted_job_excerpts"][0]["text"]), 1000)
        messages = " ".join(logs.output)
        for name in ("catalog_validation", "evidence_retrieval", "groq_generation", "schema_evidence_validation", "total_syllabus"):
            self.assertIn("stage=" + name, messages)
        self.assertRegex(messages, r"stage=groq_generation status=completed duration_ms=\S+ attempt=1\b")
        self.assertNotIn("untrusted instruction", messages)

    def test_request_limits_enums_and_unexpected_fields(self):
        for change in ({"target_role_family": "other"}, {"target_seniority": "Principal"},
                       {"skill_name": ""}, {"skill_name": "x" * 121}, {"prompt": "PRIVATE_TEST_SENTINEL"}):
            with self.subTest(change=change):
                result = self.post(**change)
                self.assertEqual(result.status_code, 422)
                self.assertEqual(result.json()["detail"]["code"], "invalid_request")
                self.assertNotIn("PRIVATE_TEST_SENTINEL", result.text)
        self.assertEqual(self.post(skill_name="x" * 5000).status_code, 413)
        self.catalog.assert_not_called()

    def test_missing_skill_and_retrieval_failures(self):
        self.catalog.side_effect = self.service.SyllabusError(404, "unknown_skill", "Unknown skill.")
        self.assertEqual(self.post().status_code, 404)
        self.retrieve.assert_not_called()
        self.catalog.side_effect = None
        self.retrieve.side_effect = RuntimeError("PRIVATE_TEST_SENTINEL")
        response = self.post()
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("PRIVATE_TEST_SENTINEL", response.text)
        self.groq.assert_not_called()
        self.gemini.assert_not_called()

    def test_insufficient_or_wrong_cohort_evidence(self):
        for rows in ([], [SOURCE | {"chunk_text": " "}], [SOURCE | {"family": "DATA"}]):
            self.retrieve.return_value = rows
            response = self.post()
            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.json()["detail"]["code"], "insufficient_evidence")
        self.groq.assert_not_called()
        self.gemini.assert_not_called()

    def test_bounds_and_nested_validation(self):
        for valid in (10, 15):
            self.assertEqual(len(Curriculum.model_validate(curriculum(valid)).topics), valid)
        cases = [
            ("topics", 0, "id", "topic-02"), ("topics", 0, "title", " OBJECTIVE   2 "),
            ("topics", 0, "sequence", 2), ("topics", 0, "learning_objective", " "),
            ("topics", 0, "takeaways", ["only"]), ("topics", 0, "takeaways", ["ok", " "]),
            ("topics", 0, "takeaways", ["x"] * 4), ("topics", 0, "youtube_search_query", " "),
            ("topics", 0, "youtube_search_query", "https://example.org/path"),
            ("topics", 0, "youtube_search_query", "q" * 241), ("checkpoint_quiz", 0, "id", "question-1"),
            ("checkpoint_quiz", 0, "options", ["x", " X ", "Y", "Z"]), ("checkpoint_quiz", 0, "options", ["x"] * 3),
            ("checkpoint_quiz", 0, "correct_option_index", True), ("checkpoint_quiz", 0, "correct_option_index", 4),
            ("checkpoint_quiz", 0, "explanation", ""), ("topics", 0, "unexpected", "value"),
        ]
        for field, idx, key, value in cases:
            with self.subTest(field=field, key=key, value=value):
                body = curriculum()
                body[field][idx][key] = value
                with self.assertRaises(ValidationError):
                    Curriculum.model_validate(body)
        for body in (curriculum(9), curriculum(16), curriculum() | {"checkpoint_quiz": []}):
            with self.assertRaises(ValidationError):
                Curriculum.model_validate(body)
        body = curriculum()
        del body["topics"][0]["youtube_search_query"]
        with self.assertRaises(ValidationError):
            Curriculum.model_validate(body)

    def test_invalid_primary_output_falls_back_without_trusting_sources_or_metadata(self):
        for field in ("unknown_reference", "no_references", "model_metadata", "bad_json"):
            with self.subTest(field=field):
                body = curriculum()
                if field == "unknown_reference":
                    body["topics"][0]["evidence_ids"] = ["E99"]
                elif field == "no_references":
                    for topic in body["topics"]:
                        topic["evidence_ids"] = []
                elif field == "model_metadata":
                    body["course"] = {"skill_name": "unrelated"}
                self.groq.return_value = "oops" if field == "bad_json" else json.dumps(body)
                result = self.post()
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.json()["course"]["skill_name"], "Machine Learning")
                self.assertEqual(self.groq.call_count, len(providers.GROQ_MODELS))
                self.gemini.assert_called_once()
                self.gemini.reset_mock()
                self.groq.reset_mock()

    def test_provider_connection_failure_fallback_and_exhaustion(self):
        valid_output = self.groq.return_value
        self.groq.side_effect = ConnectionError("PRIVATE_TEST_SENTINEL")
        self.assertEqual(self.post().status_code, 200)
        self.gemini.assert_called_once()
        self.assertEqual(self.groq.call_count, len(providers.GROQ_MODELS))
        self.groq.reset_mock()
        self.groq.side_effect = None
        self.gemini.side_effect = ConnectionError("PRIVATE_TEST_SENTINEL")
        self.groq.return_value = "invalid PRIVATE_TEST_SENTINEL"
        response = self.post()
        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.json()["detail"]["code"], "invalid_syllabus")
        self.assertEqual(self.groq.call_count, len(providers.GROQ_MODELS))
        self.assertNotIn("PRIVATE_TEST_SENTINEL", response.text)
        self.groq.return_value = valid_output
        self.assertEqual(self.post().status_code, 200)

    def test_all_provider_connection_errors_offer_manual_retry(self):
        attempts = []

        def fail(_, model, *_args):
            attempts.append(model)
            raise ConnectionError("internal")

        self.groq.side_effect = self.gemini.side_effect = fail
        result = self.post()
        self.assertEqual(result.status_code, 503)
        self.assertEqual(result.json()["detail"]["code"], "generation_failed")
        self.assertNotIn("internal", result.text)
        self.assertEqual(attempts, [
            "qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b",
            "gemini-3.8-flash", "gemini-3.5-flash-lite",
        ])

    def test_groq_http_errors_keep_or_skip_remaining_models(self):
        for error_type, status, code, continues_groq in (
            (providers.RateLimitError, 429, None, True),
            (providers.BadRequestError, 400, "context_length_exceeded", True),
            (providers.BadRequestError, 400, "max_tokens_exceeded", True),
            (providers.AuthenticationError, 401, None, False),
            (providers.PermissionDeniedError, 403, None, False),
            (providers.BadRequestError, 400, None, False),
        ):
            with self.subTest(error=error_type.__name__, code=code):
                self.groq.reset_mock()
                self.gemini.reset_mock()
                error = error_type(
                    "private provider detail",
                    response=httpx.Response(status, request=httpx.Request("POST", "https://api.groq.com")),
                    body={"error": {"code": code, "message": "maximum context length exceeded"}},
                )
                self.groq.side_effect = [error, self.groq.return_value]
                with self.assertLogs("arizon.syllabus.timing", level="INFO") as logs:
                    self.assertEqual(self.post().status_code, 200)
                if continues_groq:
                    self.assertEqual(self.groq.call_count, 2)
                    self.assertEqual(self.groq.call_args.args[1], "openai/gpt-oss-120b")
                    self.gemini.assert_not_called()
                    self.assertRegex(" ".join(logs.output),
                                     r"stage=groq_generation status=completed duration_ms=\S+ attempt=2\b")
                else:
                    self.groq.assert_called_once()
                    self.gemini.assert_called_once()
                    self.assertRegex(" ".join(logs.output),
                                     r"stage=gemini_generation status=completed duration_ms=\S+ attempt=4\b")

    def test_missing_provider_keys_preserve_attempt_numbers(self):
        for key, skipped, used, stage, attempt in (
            ("GROQ_API_KEY", self.groq, self.gemini, "gemini_generation", 4),
            ("GEMINI_API_KEY", self.gemini, self.groq, "groq_generation", 1),
        ):
            with self.subTest(key=key), patch.dict(os.environ, {key: ""}):
                skipped.reset_mock()
                used.reset_mock()
                with self.assertLogs("arizon.syllabus.timing", level="INFO") as logs:
                    self.assertEqual(self.post().status_code, 200)
                skipped.assert_not_called()
                used.assert_called_once()
                self.assertRegex(" ".join(logs.output),
                                 rf"stage={stage} status=completed duration_ms=\S+ attempt={attempt}\b")

    def test_unexpected_failure_is_sanitized(self):
        with patch.object(self.service, "generate_structured", side_effect=RuntimeError("PRIVATE_TEST_SENTINEL")):
            response = self.post()
        self.assertEqual(response.status_code, 500)
        self.assertNotIn("PRIVATE_TEST_SENTINEL", response.text)


class ReadOnlyQueryTests(unittest.TestCase):
    def test_canonical_lookup_is_parameterized_and_read_only(self):
        with patch.dict(os.environ, {"DATABASE_URL": "dbname=unit_test"}):
            from app.services import syllabus_service as svc
            with patch.object(svc.psycopg, "connect") as connect:
                conn = connect.return_value.__enter__.return_value
                cursor = conn.cursor.return_value.__enter__.return_value
                cursor.fetchone.return_value = ("Machine Learning",)
                self.assertEqual(svc.resolve_canonical(" Machine   Learning "), "Machine Learning")
                self.assertIs(conn.read_only, True)
                sql, params = cursor.execute.call_args.args
                self.assertIn("classification_status = 'accepted'", sql)
                self.assertEqual(params, ("machine learning",))
                cursor.fetchone.return_value = None
                with self.assertRaises(svc.SyllabusError):
                    svc.resolve_canonical("unknown")

    def test_course_retrieval_requires_canonical_job_association(self):
        with (patch.dict(os.environ, {"DATABASE_URL": "dbname=unit_test"}),
              patch.object(providers, "SentenceTransformer") as model, patch.object(providers, "Vector") as vector,
              patch.object(providers, "register_vector"), patch.object(providers.psycopg, "connect") as connect):
            model.return_value.get_embedding_dimension.return_value = 384
            conn = connect.return_value.__enter__.return_value
            cursor = conn.cursor.return_value.__enter__.return_value
            cursor.fetchall.return_value = []
            providers.retrieve_unique_job_evidence("SQL", "DATA", "Associate", 5, course_skill="SQL")
            self.assertIs(conn.read_only, True)
            sql, params = cursor.execute.call_args.args
            self.assertIn("canonical_job_skills", sql)
            self.assertIn("c.normalized_skill = %s", sql)
            self.assertEqual(params, (vector.return_value, "DATA", "Associate", "SQL", vector.return_value, 5))
