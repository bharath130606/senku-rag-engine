import json
import os
import unittest
from contextlib import ExitStack
from unittest.mock import patch

from fastapi.testclient import TestClient
from app.schemas.syllabus import LearningCurriculum
from app.services import video_discovery
from scripts import grounded_explainer as providers
from test_syllabus import curriculum


class CustomLearningTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.dict(os.environ, {"DATABASE_URL": "dbname=unit_test", "GEMINI_API_KEY": "test", "GROQ_API_KEY": "test"}))
        from app.main import app
        self.client = stack.enter_context(TestClient(app))
        self.connect = stack.enter_context(patch("psycopg.connect", side_effect=AssertionError("unexpected database access")))
        stack.enter_context(patch.object(providers, "load_dotenv"))
        stack.enter_context(patch.object(providers.genai, "Client"))
        stack.enter_context(patch.object(providers, "Groq"))
        self.content = curriculum()
        for topic in self.content["topics"]:
            del topic["evidence_ids"]
        self.primary = stack.enter_context(patch.object(providers, "_generate_with_groq", return_value=json.dumps(self.content)))
        self.fallback = stack.enter_context(patch.object(providers, "_generate_with_gemini", return_value=json.dumps(self.content)))
        self.connection = stack.enter_context(patch.object(video_discovery, "HTTPSConnection"))

    def post(self, **updates):
        body = {"subject": "  Draw botanical illustrations ", "learning_level": "beginner", "learning_goal": "private goal"}
        return self.client.post("/api/v1/learning/custom-syllabus", json=body | updates)

    def test_custom_identity_grounding_and_timing(self):
        with self.assertLogs("arizon.custom_syllabus.timing", "INFO") as logs:
            response = self.post()
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual(result["course"], {"subject": "Draw botanical illustrations", "learning_level": "beginner",
                         "learning_goal": "private goal", "origin": "custom", "title": "Draw botanical illustrations"})
        self.assertEqual(result["grounding"], {"type": "ai_generated", "market_evidence_available": False})
        self.assertEqual(len(result["topics"]), 10)
        self.assertEqual(len(result["checkpoint_quiz"]), 3)
        self.assertNotIn("evidence_ids", response.text)
        self.assertNotIn("private goal", str(logs.output))
        self.primary.assert_called_once()
        self.assertEqual(self.primary.call_args.args[1], "qwen/qwen3.8-27b")
        self.assertIn("stage=groq_generation status=completed attempt=1", " ".join(logs.output))
        self.fallback.assert_not_called()
        self.connect.assert_not_called()

    def test_input_bounds_and_extra_fields(self):
        for changes in [{"subject": "  "}, {"subject": "x"*161}, {"learning_goal": "x"*501},
                        {"learning_level": "expert"}, {"model": "sentinel"}]:
            response = self.post(**changes)
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("sentinel", response.text)
        self.primary.assert_not_called()

    def test_nested_output_validation(self):
        for count in [9, 10, 15, 16]:
            data = curriculum(count)
            for t in data["topics"]:
                del t["evidence_ids"]
            if count in [10, 15]:
                self.assertEqual(len(LearningCurriculum.model_validate(data).topics), count)
            else:
                with self.assertRaises(ValueError):
                    LearningCurriculum.model_validate(data)
        for section, field, value in [
            ("topics","id","topic-02"), ("topics","sequence",3), ("topics","title"," Objective 2 "),
            ("topics","evidence_ids",["E1"]), ("topics","takeaways",["one"]), ("topics","youtube_search_query",""),
            ("checkpoint_quiz","options",["A","a","B","C"]), ("checkpoint_quiz","correct_option_index",4),
            ("checkpoint_quiz","id","question-1")]:
            data = json.loads(json.dumps(self.content))
            data[section][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                LearningCurriculum.model_validate(data)
        with self.assertRaises(ValueError):
            LearningCurriculum.model_validate(self.content | {"checkpoint_quiz":[]})

    def test_bounded_fallback_and_failure(self):
        self.primary.return_value = '{"course":"sentinel"}'
        self.assertEqual(self.post().status_code, 200)
        self.assertEqual(self.primary.call_count, len(providers.GROQ_MODELS))
        self.fallback.assert_called_once()
        self.assertEqual(self.fallback.call_args.args[1], "gemini-3.8-flash")
        self.fallback.return_value = "sentinel"
        response = self.post()
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("sentinel", response.text)
        self.primary.side_effect = self.fallback.side_effect = TimeoutError("sentinel")
        response = self.post()
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("sentinel", response.text)
        self.connect.assert_not_called()

    def videos(self, query="a & b"):
        return self.client.get("/api/v1/learning/videos", params={"q":query})

    def test_discovery_bounds_and_configuration(self):
        with patch.dict(os.environ, {"YOUTUBE_API_KEY": ""}):
            self.assertEqual(self.videos().status_code, 503)
        for q in [" ", "x"*241]:
            self.assertEqual(self.videos(q).status_code, 422)
        self.connection.assert_not_called()

    @patch.dict(os.environ, {"YOUTUBE_API_KEY":"secret-sentinel"})
    def test_official_discovery_and_failures(self):
        client = self.connection.return_value
        response = client.getresponse.return_value
        response.status = 200
        item = {"id":{"videoId":"abc12345678"}, "snippet":{"title":"A &amp; B", "channelTitle":"Channel"}}
        response.read.return_value = json.dumps({"items":[item]}).encode()
        self.assertEqual(self.videos().json(), [{"video_id":"abc12345678","title":"A & B","channel":"Channel"}])
        self.connection.assert_called_with("www.googleapis.com", timeout=8)
        path = client.request.call_args.args[1]
        for val in ("q=a+%26+b", "part=snippet", "type=video", "videoEmbeddable=true", "videoSyndicated=true", "maxResults=5"):
            self.assertIn(val,path)
        self.assertNotIn("secret-sentinel",path)
        response.read.return_value = b'{"items":[]}'
        self.assertEqual(self.videos().json(), [])
        for bad in [b"{}", b'{"items":[null]}', json.dumps({"items":[item | {"id":{"videoId":"invalid"}}]}).encode(), b"x"*65537]:
            response.read.return_value = bad
            self.assertEqual(self.videos().status_code,502)
        for status, expected in [(403,503), (429,503), (500,502)]:
            response.status = status
            result = self.videos()
            self.assertEqual(result.status_code,expected)
            self.assertNotIn("secret-sentinel",result.text)
        client.getresponse.side_effect = TimeoutError()
        self.assertEqual(self.videos().status_code,504)
