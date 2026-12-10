import json
import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from threading import Barrier
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.services import explanation_service
from scripts import grounded_explainer


TARGET_ROLE = {"family": "AI_ML", "seniority": "Associate"}
REQUEST = {
    "current_skills": ["Python", "Unknown"],
    "target_role_family": TARGET_ROLE["family"],
    "target_seniority": TARGET_ROLE["seniority"],
}
MATCHES = {
    "matched_skills": [
        {
            "input_skill": "Python",
            "normalized_skill": "Python",
            "classification": "TECHNICAL_SKILL",
            "match_status": "MATCHED",
        }
    ],
    "unmatched_skills": [{"input_skill": "Unknown", "match_status": "UNMATCHED"}],
}
SKILLS = ["Python", "Model Training", "PyTorch", "Git", "Docker", "SQL", "Linux"]
MARKET_DEMAND = {
    "target_role_family": TARGET_ROLE["family"],
    "target_seniority": TARGET_ROLE["seniority"],
    "total_postings": 100,
    "skills": [
        {
            "normalized_skill": skill,
            "classification": "TECHNICAL_SKILL",
            "job_demand": 60 - index,
            "total_postings": 100,
            "demand_percentage": float(60 - index),
        }
        for index, skill in enumerate(SKILLS)
    ],
}
EVIDENCE = [{"evidence_id": "E1", "job_link": "https://example.com/job/1"}]

DETERMINISTIC_STAGES = [
    "catalog_skill_matching", "sql_market_demand", "skill_gap_analysis", "roadmap_generation",
]
RETRIEVAL_STAGES = [
    "embedding_model_initialization", "query_embedding_generation", "pgvector_evidence_retrieval",
]
EXPLANATION_STAGES = RETRIEVAL_STAGES + [
    "gemini_generation", "groq_generation", "schema_evidence_validation",
]


def valid_explanation():
    return {
        "skill": "Model Training",
        "target_role": TARGET_ROLE["family"],
        "target_seniority": TARGET_ROLE["seniority"],
        "demand_summary": {
            "job_demand": 59,
            "total_postings": 100,
            "demand_percentage": 59.0,
        },
        "why_it_matters": "The retrieved role requires model training.",
        "employer_expectations": [
            {
                "expectation": "Train models",
                "explanation": "The job lists model training.",
                "evidence_ids": ["E1"],
            }
        ],
        "learning_direction": [
            {"topic": "Model evaluation", "reason": "Supports training.", "evidence_ids": ["E1"]}
        ],
        "evidence_summary": [{"evidence_id": "E1", "relevance": "Lists model training."}],
        "limitations": ["One evidence record."],
    }


class AnalysisExplanationTests(unittest.TestCase):
    def setUp(self):
        with patch.dict(os.environ, {"DATABASE_URL": "dbname=unit_test"}):
            from app import main

        stack = ExitStack()
        self.addCleanup(stack.close)
        self.client = stack.enter_context(TestClient(main.app))
        self.demand = stack.enter_context(
            patch.object(main, "get_skill_demand", return_value=MARKET_DEMAND)
        )
        stack.enter_context(patch.object(main, "match_student_skills", return_value=MATCHES))
        self.retrieve = stack.enter_context(
            patch.object(explanation_service, "retrieve_unique_job_evidence", return_value=EVIDENCE)
        )
        stack.enter_context(patch.object(grounded_explainer, "load_dotenv"))
        stack.enter_context(patch.object(grounded_explainer, "Groq"))
        stack.enter_context(patch.dict(os.environ, {
            "DATABASE_URL": "dbname=unit_test", "GEMINI_API_KEY": "", "GROQ_API_KEY": "test",
        }))
        self.generate = stack.enter_context(patch.object(grounded_explainer, "_generate_with_groq"))

    def analyze(self):
        response = self.client.post("/api/v1/analyze", json=REQUEST)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def timing_records(self, captured):
        records = []
        for record in captured.records:
            if record.name != "senku.timing":
                continue
            message = record.getMessage()
            name, *fields = message.split()
            self.assertEqual(name, "analysis_timing")
            entry = dict(field.split("=", 1) for field in fields)
            self.assertEqual(
                set(entry), {"request_id", "stage", "status", "duration_ms", "attempt"}
            )
            self.assertRegex(entry["request_id"], r"^[a-f0-9]{32}$")
            self.assertGreaterEqual(float(entry["duration_ms"]), 0)
            if entry["status"] == "skipped":
                self.assertEqual(float(entry["duration_ms"]), 0)
                self.assertEqual(entry["attempt"], "-")
            records.append(entry)
        return records

    def assert_generated(self, result, model, provider="Groq"):
        self.assertEqual(result["status"], "success")
        self.assertEqual(result["explanation_status"], "generated")
        self.assertEqual(
            result["grounded_explanation"],
            {
                "skill": "Model Training",
                "provider": f"{provider}: {model}",
                "evidence_count": len(EVIDENCE),
                "explanation": valid_explanation(),
            },
        )

    def test_valid_nested_explanation_passes_response_validation(self):
        self.generate.return_value = json.dumps(valid_explanation())
        self.assert_generated(self.analyze(), grounded_explainer.GROQ_MODELS[0])
        self.generate.assert_called_once()

    def test_invalid_nested_explanation_tries_next_model_with_same_evidence(self):
        malformed = valid_explanation()
        del malformed["evidence_summary"][0]["relevance"]
        self.generate.side_effect = [json.dumps(malformed), json.dumps(valid_explanation())]

        self.assert_generated(self.analyze(), grounded_explainer.GROQ_MODELS[1])
        first_call, second_call = self.generate.call_args_list
        self.assertEqual(first_call.args[-1], second_call.args[-1])
        self.retrieve.assert_called_once_with(
            query="Model Training", family="AI_ML", level="Associate", top_k=5
        )

    def test_invalid_nested_explanations_preserve_deterministic_analysis(self):
        cases = {
            "malformed evidence summary": {"evidence_summary": [{"evidence_id": "E1"}]},
            "missing employer explanation": {
                "employer_expectations": [{"expectation": "Train models", "evidence_ids": ["E1"]}]
            },
            "wrong learning reason type": {
                "learning_direction": [{"topic": "Training", "reason": 123, "evidence_ids": ["E1"]}]
            },
            "wrong limitation element type": {"limitations": [{"text": "One record."}]},
        }
        for name, overrides in cases.items():
            with self.subTest(name=name):
                self.generate.reset_mock()
                self.generate.return_value = json.dumps({**valid_explanation(), **overrides})
                with self.assertLogs("senku", level="ERROR"):
                    result = self.analyze()

                self.assertEqual(result["status"], "partial_success")
                self.assertEqual(result["explanation_status"], "unavailable")
                self.assertIsNone(result["grounded_explanation"])
                self.assertEqual(self.generate.call_count, len(grounded_explainer.GROQ_MODELS))
                self.assertEqual(result["market_demand"], MARKET_DEMAND)
                self.assertEqual(result["student"]["matched_skills"], MATCHES["matched_skills"])
                self.assertEqual(result["student"]["unmatched_skills"], MATCHES["unmatched_skills"])
                self.assertEqual(
                    result["skill_gap_analysis"]["skills"],
                    [
                        {**skill, "student_status": "ALREADY_HAVE" if index == 0 else "MISSING"}
                        for index, skill in enumerate(MARKET_DEMAND["skills"])
                    ],
                )
                self.assertEqual(
                    [item["skill"] for item in result["roadmap"]["items"]], SKILLS[1:6]
                )

    def test_no_roadmap_returns_not_required_without_retrieval(self):
        self.demand.return_value = {**MARKET_DEMAND, "skills": MARKET_DEMAND["skills"][:1]}

        with self.assertLogs("senku.timing", level="INFO") as captured:
            result = self.analyze()

        self.assertEqual(result["status"], "success")
        self.assertEqual(result["explanation_status"], "not_required")
        self.assertIsNone(result["grounded_explanation"])
        self.assertEqual(result["roadmap"]["items"], [])
        self.retrieve.assert_not_called()
        self.generate.assert_not_called()

        records = self.timing_records(captured)
        self.assertEqual(
            {entry["stage"] for entry in records if entry["status"] == "skipped"},
            set(EXPLANATION_STAGES),
        )
        self.assertEqual(records[-1]["stage"], "total_analysis")
        self.assertEqual(records[-1]["status"], "completed")

    def test_measures_retrieval_and_separate_generation_and_validation_attempts(self):
        malformed = valid_explanation()
        malformed["employer_expectations"][0]["evidence_ids"] = ["E99"]
        self.generate.side_effect = [
            json.dumps(malformed),
            TimeoutError("private provider detail"),
            ConnectionError("private provider detail"),
        ]
        self.retrieve.side_effect = grounded_explainer.retrieve_unique_job_evidence

        with (
            patch.object(grounded_explainer, "SentenceTransformer") as transformer,
            patch.object(grounded_explainer, "Vector"),
            patch.object(grounded_explainer.psycopg, "connect") as connect,
            patch.object(grounded_explainer, "register_vector"),
            patch.object(grounded_explainer.genai, "Client"),
            patch.dict(os.environ, {"GEMINI_API_KEY": "test"}),
            patch.object(
                grounded_explainer, "_generate_with_gemini",
                return_value=json.dumps(valid_explanation()),
            ) as gemini,
            self.assertLogs("senku.timing", level="INFO") as captured,
        ):
            transformer.return_value.get_embedding_dimension.return_value = 384
            connection = connect.return_value.__enter__.return_value
            cursor = connection.cursor.return_value.__enter__.return_value
            cursor.fetchall.return_value = [
                (EVIDENCE[0]["job_link"], "AI_ML", "Associate", 0, "test evidence", 0.7),
            ]
            self.assert_generated(self.analyze(), "gemini-3.8-flash", "Google Gemini")

        gemini.assert_called_once()
        self.assertEqual(self.generate.call_count, 3)
        self.assertEqual(gemini.call_args.args[-1], self.generate.call_args.args[-1])
        records = self.timing_records(captured)
        self.assertEqual(len({entry["request_id"] for entry in records}), 1)
        self.assertEqual(
            [(entry["stage"], entry["status"], entry["attempt"]) for entry in records],
            [(stage, "completed", "-") for stage in DETERMINISTIC_STAGES + RETRIEVAL_STAGES]
            + [
                ("groq_generation", "completed", "1"),
                ("schema_evidence_validation", "failed", "1"),
                ("groq_generation", "failed", "2"),
                ("groq_generation", "failed", "3"),
                ("gemini_generation", "completed", "4"),
                ("schema_evidence_validation", "completed", "4"),
                ("total_analysis", "completed", "-"),
            ],
        )
        self.assertGreaterEqual(
            float(records[-1]["duration_ms"]),
            max(float(entry["duration_ms"]) for entry in records[:-1]),
        )

    def test_gemini_is_skipped_when_groq_qwen_succeeds(self):
        self.generate.return_value = json.dumps(valid_explanation())
        with (
            patch.object(grounded_explainer.genai, "Client"),
            patch.dict(os.environ, {"GEMINI_API_KEY": "test"}),
            patch.object(
                grounded_explainer, "_generate_with_gemini",
                return_value=json.dumps(valid_explanation()),
            ) as gemini,
            self.assertLogs("senku.timing", level="INFO") as captured,
        ):
            result = self.analyze()

        self.assert_generated(result, "qwen/qwen3.8-27b")
        self.generate.assert_called_once()
        gemini.assert_not_called()
        outcomes = {entry["stage"]: entry["status"] for entry in self.timing_records(captured)}
        self.assertEqual(outcomes["groq_generation"], "completed")
        self.assertEqual(outcomes["gemini_generation"], "skipped")

    def test_failed_model_initialization_preserves_partial_response_without_logging_details(self):
        private_detail = "private connection or model detail"
        self.retrieve.side_effect = grounded_explainer.retrieve_unique_job_evidence
        with (
            patch.object(
                grounded_explainer, "SentenceTransformer", side_effect=RuntimeError(private_detail)
            ),
            self.assertLogs("senku", level="INFO") as captured,
        ):
            result = self.analyze()

        self.assertEqual(result["status"], "partial_success")
        self.assertEqual(result["explanation_status"], "unavailable")
        self.assertIsNone(result["grounded_explanation"])
        self.assertEqual(result["market_demand"], MARKET_DEMAND)
        self.generate.assert_not_called()
        self.assertNotIn(private_detail, "\n".join(captured.output))
        outcomes = {entry["stage"]: entry["status"] for entry in self.timing_records(captured)}
        self.assertEqual(outcomes["embedding_model_initialization"], "failed")
        self.assertEqual(outcomes["total_analysis"], "completed")
        for stage in EXPLANATION_STAGES[1:]:
            self.assertEqual(outcomes[stage], "skipped")

    def test_overlapping_requests_have_independent_timing_and_preserve_http_errors(self):
        self.demand.return_value = {**MARKET_DEMAND, "skills": MARKET_DEMAND["skills"][:1]}
        overlap = Barrier(2, timeout=10)

        def match(skills):
            overlap.wait()
            if skills == [" "]:
                raise ValueError("At least one valid student skill is required.")
            return MATCHES

        def post(skills):
            with TestClient(self.client.app) as client:
                return client.post("/api/v1/analyze", json={**REQUEST, "current_skills": skills})

        with (
            patch("app.main.match_student_skills", side_effect=match),
            self.assertLogs("senku.timing", level="INFO") as captured,
            ThreadPoolExecutor(max_workers=2) as workers,
        ):
            success = workers.submit(post, REQUEST["current_skills"])
            failure = workers.submit(post, [" "])
            response = success.result()
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["explanation_status"], "not_required")
            error = failure.result()
            self.assertEqual(error.status_code, 400)
            self.assertEqual(error.json(), {"detail": "At least one valid student skill is required."})

        by_request = {}
        for entry in self.timing_records(captured):
            stages = by_request.setdefault(entry["request_id"], {})
            self.assertNotIn(entry["stage"], stages)
            stages[entry["stage"]] = entry["status"]
        self.assertCountEqual(
            by_request.values(),
            [
                {**dict.fromkeys(DETERMINISTIC_STAGES, "completed"),
                 **dict.fromkeys(EXPLANATION_STAGES, "skipped"), "total_analysis": "completed"},
                {**dict.fromkeys(DETERMINISTIC_STAGES[1:] + EXPLANATION_STAGES, "skipped"),
                 "catalog_skill_matching": "failed", "total_analysis": "failed"},
            ],
        )
