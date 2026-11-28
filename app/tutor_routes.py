"""Local-only tutor API with scoped request and error handling."""

import asyncio

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute

from app.schemas.tutor import TutorAnswer, TutorRequest, TutorStatus
from app.services.ollama_tutor import OllamaTutor, TutorError
from app.services.tutor_service import TutorService

LOOPBACK = {"127.0.0.1", "::1"}
LOCAL_ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}
MAX_BODY_BYTES = 64 * 1024


class TutorRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def validated(request: Request):
            origin = request.headers.get("origin")
            if (request.client is None or request.client.host not in LOOPBACK
                    or request.url.hostname not in (LOOPBACK | {"localhost"})
                    or (origin is not None and origin not in LOCAL_ORIGINS)):
                raise HTTPException(403, {
                    "code": "LOCAL_TUTOR_REQUIRED", "message": "Open Arizon and its tutor backend on this computer.",
                })
            if request.method == "POST":
                if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
                    raise HTTPException(415, {
                        "code": "INVALID_REQUEST", "message": "Send the tutoring request as JSON.",
                    })
                body = bytearray()
                async for chunk in request.stream():
                    if len(body) + len(chunk) > MAX_BODY_BYTES:
                        raise HTTPException(413, {"code": "INVALID_REQUEST", "message": "Shorten the tutoring request."})
                    body.extend(chunk)

                upstream_receive = request.receive
                delivered = False

                async def receive():
                    nonlocal delivered
                    if delivered:
                        return await upstream_receive()
                    delivered = True
                    return {"type": "http.request", "body": bytes(body), "more_body": False}

                request = Request(request.scope, receive)
            try:
                return await handler(request)
            except RequestValidationError:
                raise HTTPException(422, {
                    "code": "INVALID_REQUEST",
                    "message": "Enter a question of 1–1,500 characters and select a valid topic for course tutoring.",
                }) from None
            except TutorError as error:
                raise HTTPException(error.status, {"code": error.code, "message": str(error)}) from None

        return validated


router = APIRouter(prefix="/api/v1/tutor", route_class=TutorRoute)
service = TutorService(OllamaTutor())


@router.get("/status", response_model=TutorStatus, response_model_exclude_none=True)
async def status(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return await service.status()


async def _disconnect(request: Request):
    while (await request.receive())["type"] != "http.disconnect":
        pass


@router.post("/chat", response_model=TutorAnswer, response_model_exclude_none=True)
async def chat(payload: TutorRequest, request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    job = service.start(payload)
    disconnected = asyncio.create_task(_disconnect(request))
    try:
        done, _ = await asyncio.wait({job.task, disconnected}, return_when=asyncio.FIRST_COMPLETED)
        if disconnected in done:
            disconnected.result()
            job.client_disconnected = True
            return Response(status_code=499)
        return job.task.result()
    except asyncio.CancelledError:
        job.client_disconnected = True
        raise
    finally:
        disconnected.cancel()
        await asyncio.gather(disconnected, return_exceptions=True)
