import json
import os
import unittest
from contextlib import ExitStack
from unittest.mock import patch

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
        self.gemini.assert_called_once()
        self.groq.assert_not_called()
        _, _, instructions, data = self.gemini.call_args.args
        self.assertNotIn(SOURCE["chunk_text"][:30], instructions)
        self.assertEqual(len(json.loads(data)["untrusted_job_excerpts"][0]["text"]), 1000)
        messages = " ".join(logs.output)
        for name in ("catalog_validation", "evidence_retrieval", "gemini_generation", "schema_evidence_validation", "total_syllabus"):
            self.assertIn("stage=" + name, messages)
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
        self.gemini.assert_not_called()

    def test_insufficient_or_wrong_cohort_evidence(self):
        for rows in ([], [SOURCE | {"chunk_text": " "}], [SOURCE | {"family": "DATA"}]):
            self.retrieve.return_value = rows
            response = self.post()
            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.json()["detail"]["code"], "insufficient_evidence")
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
                self.gemini.return_value = "oops" if field == "bad_json" else json.dumps(body)
                result = self.post()
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.json()["course"]["skill_name"], "Machine Learning")
                self.assertEqual(self.gemini.call_count, len(providers.GEMINI_MODELS))
                self.assertEqual(self.groq.call_count, 1)
                self.gemini.reset_mock()
                self.groq.reset_mock()

    def test_provider_connection_failure_fallback_and_exhaustion(self):
        self.gemini.side_effect = ConnectionError("PRIVATE_TEST_SENTINEL")
        self.assertEqual(self.post().status_code, 200)
        self.groq.assert_called_once()
        self.groq.reset_mock()
        self.groq.return_value = "invalid PRIVATE_TEST_SENTINEL"
        response = self.post()
        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.json()["detail"]["code"], "invalid_syllabus")
        self.assertEqual(self.groq.call_count, len(providers.GROQ_MODELS))
        self.assertNotIn("PRIVATE_TEST_SENTINEL", response.text)

    def test_all_provider_connection_errors_offer_manual_retry(self):
        self.gemini.side_effect = ConnectionError("internal")
        self.groq.side_effect = ConnectionError("internal")
        result = self.post()
        self.assertEqual(result.status_code, 503)
        self.assertEqual(result.json()["detail"]["code"], "generation_failed")
        self.assertNotIn("internal", result.text)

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
