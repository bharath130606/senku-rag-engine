"""Dedicated loopback-only transport and validation for the local model."""

import asyncio
import json
from typing import Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from typing_extensions import Self

from app.schemas.syllabus import bounded_text
from app.schemas.tutor import MODEL, Digest, FinishReason

BASE_URL = "http://127.0.0.1:11434"
EXPECTED_MODEL_ID = "845dbda0ea48"
STATUS_DEADLINE = 5
INFERENCE_DEADLINE = 180
OUTPUT_TOKENS = 512


class TutorError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code


def offline():
    return TutorError(503, "OLLAMA_OFFLINE", "Could not connect to local Ollama. Check that it is running and retry.")


def unavailable():
    return TutorError(503, "OLLAMA_UNAVAILABLE", "Local Ollama status is unavailable. Check Ollama and retry.")


def invalid_response():
    return TutorError(502, "INVALID_MODEL_RESPONSE", "Ollama returned an unreadable or incomplete answer. You can retry.")


def model_mismatch():
    return TutorError(502, "LOCAL_MODEL_MISMATCH", "Ollama reported a different model identity. Verify the installed model in Ollama.")


def inference_timeout():
    return TutorError(504, "INFERENCE_TIMEOUT", "The local tutor reached its time limit. Try again with a shorter question.")


class OllamaMetadata(BaseModel):
    model_config = ConfigDict(strict=True)
    name: str | None = None
    model: str | None = None
    digest: Digest | None = None
    size: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def consistent_name(self) -> Self:
        if not (self.name or self.model) or (self.name and self.model and self.name != self.model):
            raise ValueError("Invalid model name")
        return self

    @property
    def digest_mismatch(self) -> bool:
        return bool(self.digest and not self.digest.lower().removeprefix("sha256:").startswith(EXPECTED_MODEL_ID))


class OllamaTags(BaseModel):
    model_config = ConfigDict(strict=True)
    models: list[OllamaMetadata]


class OllamaMessage(BaseModel):
    model_config = ConfigDict(strict=True)
    role: Literal["assistant"]
    content: bounded_text(8192)


class OllamaAnswer(BaseModel):
    model_config = ConfigDict(strict=True)
    message: OllamaMessage
    finish_reason: FinishReason | None = None
    truncated: bool
    timing: dict[str, float | int | str]


class OllamaTutor:
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None):
        self._transport = transport

    def _client(self, timeout: float) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=BASE_URL,
            timeout=httpx.Timeout(timeout, connect=2.5),
            trust_env=False,
            follow_redirects=False,
            transport=self._transport,
        )

    @staticmethod
    async def _json(client: httpx.AsyncClient, method: str, path: str, *, limit: int, **kwargs):
        async with client.stream(method, path, **kwargs) as response:
            response.raise_for_status()
            body = bytearray()
            async for chunk in response.aiter_bytes():
                if len(body) + len(chunk) > limit:
                    raise ValueError("Oversized Ollama response")
                body.extend(chunk)
        return json.loads(body)

    async def _tags(self) -> OllamaMetadata | None:
        async with self._client(STATUS_DEADLINE) as client:
            data = await self._json(client, "GET", "/api/tags", limit=256 * 1024)
        matches = [entry for entry in OllamaTags.model_validate(data).models if (entry.name or entry.model) == MODEL]
        if len(matches) > 1:
            raise ValueError("Ambiguous model listing")
        return next(iter(matches), None)

    async def installed_model(self) -> OllamaMetadata | None:
        try:
            return await asyncio.wait_for(self._tags(), STATUS_DEADLINE)
        except (httpx.ConnectError, httpx.ConnectTimeout):
            raise offline() from None
        except (asyncio.TimeoutError, httpx.HTTPError, ValueError):
            raise unavailable() from None

    async def generate(self, messages: list[dict[str, str]]) -> OllamaAnswer:
        installed = await self.installed_model()
        if installed is None:
            raise TutorError(503, "MODEL_NOT_INSTALLED", "Install or verify qwen2.5:7b in local Ollama before retrying.")
        if installed.digest_mismatch:
            raise model_mismatch()

        payload = {
            "model": MODEL, "messages": messages, "stream": False, "keep_alive": "5m",
            "options": {"temperature": 0.3, "num_ctx": 4096, "num_predict": OUTPUT_TOKENS},
        }
        try:
            async with self._client(INFERENCE_DEADLINE) as client:
                data = await self._json(client, "POST", "/api/chat", limit=64 * 1024, json=payload)
        except (httpx.ConnectError, httpx.ConnectTimeout):
            raise offline() from None
        except httpx.TimeoutException:
            raise inference_timeout() from None
        except httpx.HTTPError:
            raise TutorError(502, "OLLAMA_UNAVAILABLE", "Local Ollama could not complete the request. You can retry.") from None
        except ValueError:
            raise invalid_response() from None

        if (not isinstance(data, dict) or data.get("done") is not True
                or data.get("error") or not isinstance(data.get("message"), dict)):
            raise invalid_response()
        message = data["message"]
        if "model" in data and data["model"] != MODEL:
            raise model_mismatch()
        if "digest" in data:
            try:
                metadata = OllamaMetadata(name=MODEL, digest=data["digest"])
            except ValidationError:
                raise invalid_response() from None
            if metadata.digest_mismatch:
                raise model_mismatch()
        if any(item.get("tool_calls") not in (None, []) or item.get("function_call") is not None
               for item in (data, message)):
            raise invalid_response()
        reason = data.get("done_reason")
        try:
            timing = ollama_timing(data)
            return OllamaAnswer(
                message=message, finish_reason=reason,
                truncated=reason == "length" or (reason is None and timing.get("eval_count", 0) >= OUTPUT_TOKENS),
                timing=timing,
            )
        except ValidationError:
            raise invalid_response() from None


def ollama_timing(data: dict) -> dict[str, float | int | str]:
    timing: dict[str, float | int | str] = {}
    for field in ("total_duration", "load_duration", "prompt_eval_duration", "eval_duration"):
        value = data.get(field)
        if type(value) is int and 0 <= value <= 2**63 - 1:
            timing[f"{field}_ms"] = round(value / 1_000_000, 3)
    for field in ("prompt_eval_count", "eval_count"):
        value = data.get(field)
        if type(value) is int and 0 <= value <= 2**31 - 1:
            timing[field] = value
    if "eval_duration_ms" in timing and data["eval_duration"] > 0 and "eval_count" in timing:
        timing["tokens_per_second"] = round(timing["eval_count"] * 1_000_000_000 / data["eval_duration"], 2)
    return timing
