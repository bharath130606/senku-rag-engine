import json
import os
import unittest
from contextlib import ExitStack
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
        stack.enter_context(patch.dict(os.environ, {"GEMINI_API_KEY": "", "GROQ_API_KEY": "test"}))
        self.generate = stack.enter_context(patch.object(grounded_explainer, "_generate_with_groq"))

    def analyze(self):
        response = self.client.post("/api/v1/analyze", json=REQUEST)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def assert_generated(self, result, model):
        self.assertEqual(result["status"], "success")
        self.assertEqual(result["explanation_status"], "generated")
        self.assertEqual(
            result["grounded_explanation"],
            {
                "skill": "Model Training",
                "provider": f"Groq: {model}",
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

        result = self.analyze()

        self.assertEqual(result["status"], "success")
        self.assertEqual(result["explanation_status"], "not_required")
        self.assertIsNone(result["grounded_explanation"])
        self.assertEqual(result["roadmap"]["items"], [])
        self.retrieve.assert_not_called()
        self.generate.assert_not_called()
