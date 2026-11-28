"""HTTP-boundary regression coverage. No Ollama, cloud model or database is used."""

import asyncio
import importlib
import json
import os
from contextlib import ExitStack
from pathlib import Path
import unittest
from unittest.mock import patch

import httpx

from app import tutor_routes
from app.schemas.tutor import MODEL
from app.services import ollama_tutor
from app.services.ollama_tutor import BASE_URL, OllamaTutor
from app.services.tutor_service import TutorService
from scripts import grounded_explainer as providers

API = "/api/v1/tutor"
QUESTION = "Private learner question"
ANSWER = "Private tutor answer"
TAKEAWAY = "Private takeaway"
DIGEST = "sha256:845dbda0ea48" + "0" * 52
READY = {"models": [{"name": MODEL, "model": MODEL, "digest": DIGEST, "size": 4683087561}]}
CONTEXT = {
    "course_id": '["roadmap","sql","AI_ML","Associate",1]',
    "course_origin": "roadmap", "course_title": "SQL", "topic_id": "topic-01",
    "topic_title": "Relational tables", "learning_objective": "Understand row and column structure.",
    "takeaways": [TAKEAWAY, "Rows represent records."],
}


def assistant(**fields):
    return {
        "model": MODEL, "done": True, "done_reason": "stop",
        "message": {"role": "assistant", "content": ANSWER},
        **fields,
    }


class TutorTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.gemini = stack.enter_context(patch.object(providers, "_generate_with_gemini", side_effect=AssertionError))
        self.groq = stack.enter_context(patch.object(providers, "_generate_with_groq", side_effect=AssertionError))
        self.database = stack.enter_context(patch("psycopg.connect", side_effect=AssertionError))
        stack.enter_context(patch.dict(os.environ, {
            "HTTP_PROXY": "http://192.0.2.1:3128", "ALL_PROXY": "http://192.0.2.1:3128", "NO_PROXY": "",
        }))

        self.requests = []
        self.tags_result = READY
        self.chat_result = assistant()
        self.service = TutorService(OllamaTutor(httpx.MockTransport(self.respond)))
        stack.enter_context(patch.object(tutor_routes, "service", self.service))
        self.app = importlib.import_module("app.main").app
        self.api = httpx.AsyncClient(
            base_url="http://127.0.0.1:8000", transport=httpx.ASGITransport(app=self.app, client=("127.0.0.1", 55001)),
        )
        self.addAsyncCleanup(self.api.aclose)

    async def asyncTearDown(self):
        self.gemini.assert_not_called()
        self.groq.assert_not_called()
        self.database.assert_not_called()

    async def respond(self, request):
        self.requests.append(request)
        self.assertEqual(str(request.url), BASE_URL + request.url.path)
        self.assertIsNone(request.headers.get("authorization"))
        self.assertIsNone(request.headers.get("cookie"))
        if request.url.path == "/api/tags":
            self.assertEqual(request.method, "GET")
            response = self.tags_result
        else:
            self.assertEqual((request.method, request.url.path), ("POST", "/api/chat"))
            response = self.chat_result
        if isinstance(response, type) and issubclass(response, httpx.HTTPError):
            raise response("private upstream error", request=request)
        if callable(response):
            return await response(request)
        if isinstance(response, httpx.Response):
            # MockTransport attaches a request to each response.
            return response
        return httpx.Response(200, json=response)

    async def status(self):
        response = await self.api.get(API + "/status")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["cache-control"], "no-store")
        return response.json()

    async def chat(self, **fields):
        return await self.api.post(API + "/chat", json={"mode": "general", "question": QUESTION, **fields}, headers={
            "Authorization": "Bearer private-client-credential", "Cookie": "private-client-cookie",
        })

    def error(self, response, status, code):
        self.assertEqual(response.status_code, status, response.text)
        self.assertEqual(response.json()["detail"]["code"], code)
        self.assertNotRegex(response.text, r"Private|private upstream|private-client")

    async def test_health_and_import_do_not_contact_ollama_or_require_database_config(self):
        with patch.dict(os.environ, {}), patch("app.database_config.dotenv_values", side_effect=AssertionError):
            os.environ.pop("DATABASE_URL", None)
            self.assertEqual((await self.api.get("/health")).json()["status"], "healthy")
        self.assertEqual(self.requests, [])

    async def test_status_exact_installed_model_and_actual_metadata(self):
        result = await self.status()
        self.assertEqual(result, {
            "status": "ready", "provider": "ollama", "model": MODEL, "model_installed": True,
            "local_only": True, "busy": False, "digest": DIGEST, "size_bytes": READY["models"][0]["size"],
        })
        self.assertEqual([req.url.path for req in self.requests], ["/api/tags"])
        self.tags_result = {"models": [{"name": MODEL}]}
        result = await self.status()
        self.assertNotIn("digest", result)
        self.assertNotIn("size_bytes", result)

    async def test_status_missing_refused_timeout_and_malformed(self):
        scenarios = [
            ({"models": [{"name": "qwen2.5:latest"}, {"name": "other/qwen2.5:7b"}]}, "model_missing"),
            (httpx.ConnectError, "offline"), (httpx.ConnectTimeout, "offline"), (httpx.ReadTimeout, "unavailable"),
            ({"models": {}}, "unavailable"), ({"models": [{}]}, "unavailable"),
            ({"models": [{"name": MODEL, "model": "other"}]}, "unavailable"),
            (httpx.Response(200, content=b"{invalid"), "unavailable"),
            (httpx.Response(503), "unavailable"),
        ]
        for payload, expected in scenarios:
            with self.subTest(expected=expected, payload=payload):
                self.tags_result = payload
                self.assertEqual((await self.status())["status"], expected)
        self.assertTrue(all(req.url.path == "/api/tags" for req in self.requests))

    async def test_status_has_overall_deadline(self):
        async def silent(request):
            await asyncio.Event().wait()

        self.tags_result = silent
        with patch.object(ollama_tutor, "STATUS_DEADLINE", 0.02):
            self.assertEqual((await self.status())["status"], "unavailable")

    async def test_digest_mismatch_is_reported_and_generation_is_blocked(self):
        digest = "a" * 64
        self.tags_result = {"models": [{"name": MODEL, "digest": digest}]}
        status = await self.status()
        self.assertEqual(status["status"], "unavailable")
        self.assertTrue(status["model_installed"])
        self.assertTrue(status["model_digest_mismatch"])
        self.assertEqual(status["digest"], digest)
        self.error(await self.chat(), 502, "LOCAL_MODEL_MISMATCH")
        self.assertEqual([req.url.path for req in self.requests], ["/api/tags", "/api/tags"])

    async def test_general_chat_uses_fixed_options_and_complete_history(self):
        history = [{"role": "user", "content": "First question"}, {"role": "assistant", "content": "First answer"}]
        response = await self.chat(history=history)
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual(result["answer"], ANSWER)
        self.assertEqual(result["finish_reason"], "stop")
        self.assertFalse(result["truncated"])
        self.assertGreaterEqual(result["duration_ms"], 0)
        self.assertRegex(result["request_id"], r"^[a-f0-9]{32}$")
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual([req.url.path for req in self.requests], ["/api/tags", "/api/chat"])
        sent = json.loads(self.requests[-1].content)
        messages = sent.pop("messages")
        self.assertEqual(sent, {"model": MODEL, "stream": False, "keep_alive": "5m",
                                "options": {"temperature": 0.3, "num_ctx": 4096, "num_predict": 512}})
        self.assertEqual(messages[0]["role"], "system")
        self.assertIn("no tools", messages[0]["content"])
        self.assertEqual(messages[1:-1], history)
        self.assertEqual(messages[-1], {"role": "user", "content": QUESTION})
        second = (await self.chat()).json()
        self.assertNotEqual(result["request_id"], second["request_id"])

    async def test_roadmap_and_custom_course_context_stays_in_user_message(self):
        for origin in ("roadmap", "custom"):
            with self.subTest(origin=origin):
                context = {**CONTEXT, "course_origin": origin, "course_id": '["secret browser identity"]'}
                response = await self.chat(mode="course", context=context)
                self.assertEqual(response.status_code, 200, response.text)
                messages = json.loads(self.requests[-1].content)["messages"]
                self.assertNotIn(TAKEAWAY, messages[0]["content"])
                self.assertNotIn("secret browser identity", messages[-1]["content"])
                for field in ("course_title", "topic_title", "learning_objective"):
                    self.assertIn(context[field], messages[-1]["content"])
                self.assertIn(TAKEAWAY, messages[-1]["content"])
                self.assertIn(origin, messages[-1]["content"])
                self.assertIn(QUESTION, messages[-1]["content"])

    async def test_invalid_requests_are_sanitized_and_do_not_contact_ollama(self):
        turn = [{"role": "user", "content": "one"}, {"role": "assistant", "content": "two"}]
        cases = [
            {"mode": "course"}, {"context": None}, {"context": CONTEXT},
            {"mode": "course", "context": {**CONTEXT, "course_origin": "external"}},
            {"mode": "course", "context": {**CONTEXT, "topic_id": 3}},
            {"mode": "course", "context": {**CONTEXT, "takeaways": "invalid"}},
            {"mode": "course", "context": {**CONTEXT, "transcript": "Private video transcript"}},
            {"mode": "course", "context": {**CONTEXT, "course_title": "x" * 201}},
            {"question": "  "}, {"question": "x" * 1501}, {"question": []},
            {"history": turn * 4}, {"history": turn[1:]}, {"history": turn[::-1]},
            {"history": turn[:1]}, {"history": [{"role": "system", "content": "Private system prompt"}]},
            {"history": [{"role": "tool", "content": "Private tool prompt"}]},
            {"history": [{"role": "user", "content": "x" * 1200}, {"role": "assistant", "content": "y" * 801}]},
            {"model": "another-model"}, {"url": "https://example.com"},
            {"options": {"num_predict": 10000}}, {"tools": []}, {"system": "Private instruction"},
        ]
        for fields in cases:
            with self.subTest(fields=list(fields)):
                self.error(await self.chat(**fields), 422, "INVALID_REQUEST")
        self.error(await self.api.post(API + "/chat", content=b"{", headers={"Content-Type": "application/json"}),
                   422, "INVALID_REQUEST")
        self.error(await self.api.post(API + "/chat", content=b'{"mode":"general"}'), 415, "INVALID_REQUEST")
        self.error(await self.chat(question="x" * (65 * 1024)), 413, "INVALID_REQUEST")
        self.assertEqual(self.requests, [])

    async def test_prompt_drops_oldest_complete_turns_and_keeps_context(self):
        context = {**CONTEXT, "learning_objective": "o" * 700, "takeaways": ["t" * 700] * 3}
        history = [{"role": "user", "content": "old" * 200}, {"role": "assistant", "content": "a" * 600},
                   {"role": "user", "content": "recent" * 40}, {"role": "assistant", "content": "b" * 200}]
        question = "q" * 1500
        result = await self.chat(mode="course", context=context, history=history, question=question)
        self.assertEqual(result.status_code, 200, result.text)
        messages = json.loads(self.requests[-1].content)["messages"]
        self.assertEqual(messages[1:-1], history[2:])
        self.assertTrue(messages[-1]["content"].endswith(question))
        self.assertIn(context["learning_objective"], messages[-1]["content"])
        self.error(await self.chat(mode="course", question="🚀" * 1500, context=context), 422, "INVALID_REQUEST")

    async def test_unexpected_upstream_responses_map_to_safe_errors_and_release_gate(self):
        cases = [
            (httpx.ConnectError, 503, "OLLAMA_OFFLINE"), (httpx.ConnectTimeout, 503, "OLLAMA_OFFLINE"),
            (httpx.ReadTimeout, 504, "INFERENCE_TIMEOUT"),
            (httpx.Response(500, text="private upstream error"), 502, "OLLAMA_UNAVAILABLE"),
            (httpx.Response(200, content=b"{invalid"), 502, "INVALID_MODEL_RESPONSE"),
            (assistant(message={"role": "assistant", "content": " "}), 502, "INVALID_MODEL_RESPONSE"),
            (assistant(message={"role": "assistant", "content": "x" * 8193}), 502, "INVALID_MODEL_RESPONSE"),
            (assistant(message={"role": "user", "content": ANSWER}), 502, "INVALID_MODEL_RESPONSE"),
            (assistant(done=False), 502, "INVALID_MODEL_RESPONSE"),
            (assistant(done=1), 502, "INVALID_MODEL_RESPONSE"),
            (assistant(done_reason="error"), 502, "INVALID_MODEL_RESPONSE"),
            (assistant(model="qwen2.5:latest"), 502, "LOCAL_MODEL_MISMATCH"),
            (assistant(digest="a" * 64), 502, "LOCAL_MODEL_MISMATCH"),
            (assistant(message={"role": "assistant", "content": ANSWER, "tool_calls": [{"name": "run"}]}),
             502, "INVALID_MODEL_RESPONSE"),
        ]
        for payload, status, code in cases:
            with self.subTest(code=code):
                self.chat_result = payload
                self.error(await self.chat(), status, code)
                self.assertFalse(self.service.busy)
        self.chat_result = assistant()
        self.assertEqual((await self.chat()).status_code, 200)

    async def test_missing_and_unreachable_models_do_not_start_generation(self):
        for payload, code in [
            ({"models": []}, "MODEL_NOT_INSTALLED"), (httpx.ConnectError, "OLLAMA_OFFLINE"),
            ({"models": None}, "OLLAMA_UNAVAILABLE"),
        ]:
            self.tags_result = payload
            self.error(await self.chat(), 503, code)
        self.assertTrue(all(req.url.path == "/api/tags" for req in self.requests))

    async def test_truncation_is_exposed(self):
        for reason in ("length", None):
            self.chat_result = assistant(done_reason=reason, eval_count=512)
            response = await self.chat()
            self.assertEqual(response.status_code, 200, response.text)
            self.assertTrue(response.json()["truncated"])

    async def test_proxies_redirects_and_remote_api_requests_are_rejected(self):
        with patch("httpx._client.get_environment_proxies", side_effect=AssertionError) as read_proxies:
            async with OllamaTutor()._client(2) as direct:
                self.assertFalse(direct.trust_env)
                self.assertFalse(direct.follow_redirects)
                self.assertEqual(str(direct.base_url).rstrip("/"), BASE_URL)
            read_proxies.assert_not_called()
        self.chat_result = httpx.Response(307, headers={"Location": "https://example.com/protected"})
        self.error(await self.chat(), 502, "OLLAMA_UNAVAILABLE")
        self.assertEqual(len(self.requests), 2)
        self.tags_result = httpx.Response(307, headers={"Location": "https://example.com/protected"})
        self.assertEqual((await self.status())["status"], "unavailable")
        self.assertEqual(len(self.requests), 3)
        for headers in ({"host": "remote.example"}, {"origin": "https://remote.example"}):
            self.error(await self.api.get(API + "/status", headers=headers), 403, "LOCAL_TUTOR_REQUIRED")
        async with httpx.AsyncClient(
            base_url="http://127.0.0.1:8000",
            transport=httpx.ASGITransport(app=self.app, client=("192.0.2.12", 50000)),
        ) as remote:
            self.error(await remote.get(API + "/status"), 403, "LOCAL_TUTOR_REQUIRED")
        self.assertEqual(len(self.requests), 3)

    async def test_busy_across_modes_and_unrelated_health_stays_responsive(self):
        entered, finish = asyncio.Event(), asyncio.Event()

        async def generate(request):
            entered.set()
            await finish.wait()
            return httpx.Response(200, json=assistant())

        self.chat_result = generate
        pending = asyncio.create_task(self.chat())
        try:
            await asyncio.wait_for(entered.wait(), 1)
            self.error(await self.chat(mode="course", context=CONTEXT), 429, "TUTOR_BUSY")
            status = await self.status()
            self.assertEqual(status["status"], "busy")
            self.assertTrue(status["busy"])
            self.assertEqual((await self.api.get("/health")).status_code, 200)
        finally:
            finish.set()
            response = await pending
        self.assertEqual(response.status_code, 200)
        self.assertFalse(self.service.busy)
        self.assertEqual((await self.status())["status"], "ready")
        self.assertEqual(sum(req.url.path == "/api/chat" for req in self.requests), 1)

    async def test_client_disconnect_keeps_gate_until_upstream_finishes(self):
        entered, finish, client_left = asyncio.Event(), asyncio.Event(), asyncio.Event()

        async def generate(request):
            entered.set()
            await finish.wait()
            return httpx.Response(200, json=assistant())

        self.chat_result = generate
        posted = False
        body = json.dumps({"mode": "general", "question": QUESTION}).encode()

        async def receive():
            nonlocal posted
            if not posted:
                posted = True
                return {"type": "http.request", "body": body}
            await client_left.wait()
            return {"type": "http.disconnect"}

        async def send(message):
            pass

        scope = {
            "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST",
            "path": API + "/chat", "raw_path": (API + "/chat").encode(), "query_string": b"",
            "scheme": "http", "headers": [(b"content-type", b"application/json")],
            "client": ("127.0.0.1", 55123), "server": ("127.0.0.1", 8000),
        }
        with self.assertLogs("arizon.tutor.timing", level="INFO") as logs:
            pending = asyncio.create_task(self.app(scope, receive, send))
            try:
                await asyncio.wait_for(entered.wait(), 1)
                client_left.set()
                await asyncio.wait_for(pending, 1)
                self.error(await self.chat(), 429, "TUTOR_BUSY")
                self.assertTrue(self.service.busy)
            finally:
                client_left.set()
                task = self.service._job.task
                finish.set()
                await pending
                await task
        self.assertIn("client_disconnected=True", logs.output[0])
        self.assertFalse(self.service.busy)
        self.assertIsNone(self.service._job)

    async def test_deadline_waits_for_transport_cleanup_and_recovers(self):
        closing, release = asyncio.Event(), asyncio.Event()

        async def generate(request):
            try:
                await asyncio.Event().wait()
            finally:
                closing.set()
                await release.wait()

        self.chat_result = generate
        service = TutorService(OllamaTutor(httpx.MockTransport(self.respond)), deadline=0.05)
        with patch.object(tutor_routes, "service", service):
            pending = asyncio.create_task(self.chat())
            try:
                await asyncio.wait_for(closing.wait(), 1)
                self.assertTrue(service.busy)
                self.error(await self.chat(), 429, "TUTOR_BUSY")
            finally:
                release.set()
                response = await pending
            self.error(response, 504, "INFERENCE_TIMEOUT")
            self.assertFalse(service.busy)
            self.chat_result = assistant()
            self.assertEqual((await self.chat()).status_code, 200)

    async def test_safe_timing_units_and_missing_fields(self):
        self.chat_result = assistant(load_duration=4_000_000, prompt_eval_duration=-1, eval_duration=2_500_000_000,
                                    eval_count=50, prompt_eval_count=True, total_duration="private upstream value")
        with self.assertLogs("arizon.tutor.timing", level="INFO") as logs:
            result = (await self.chat(mode="course", context=CONTEXT)).json()
        line = logs.output[0]
        self.assertIn(result["request_id"], line)
        for value in ("mode=course", "load_duration_ms=4.0", "eval_duration_ms=2500.0", "eval_count=50",
                      "tokens_per_second=20.0", "finish_reason=stop", "outcome=success"):
            self.assertIn(value, line)
        for value in (QUESTION, ANSWER, TAKEAWAY, "private upstream", "credential", "prompt_eval_", "total_duration"):
            self.assertNotIn(value, line)

    async def test_tutor_modules_have_no_cloud_or_database_imports(self):
        for path in (Path("app/tutor_routes.py"), Path("app/schemas/tutor.py"), *Path("app/services").glob("*tutor*.py")):
            source = path.read_text(encoding="utf-8")
            self.assertNotRegex(source, r"(?mi)^\s*(from|import)\s+.*(?:groq|gemini|grounded_explainer|psycopg|database_config|syllabus_service)")
