from fastapi import APIRouter, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute

from app.services.custom_syllabus import CustomRequest, CustomSyllabus, generate_custom
from app.services.video_discovery import discover
from app.schemas.syllabus import Syllabus, SyllabusRequest
from app.services.syllabus_service import SyllabusError, generate_syllabus


class LearningRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def validated(request: Request):
            # This endpoint accepts just three short strings. Bound chunked bodies too.
            body = bytearray()
            async for chunk in request.stream():
                if len(body) + len(chunk) > 4096:
                    raise HTTPException(413, {"code": "request_too_large", "message": "The request is too large."})
                body.extend(chunk)

            delivered = False

            async def receive():
                nonlocal delivered
                if delivered:
                    return await request.receive()
                delivered = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}

            try:
                return await handler(Request(request.scope, receive))
            except RequestValidationError:
                message = "Invalid skill or target context." if request.url.path.endswith("/syllabus") else "Invalid learning request."
                raise HTTPException(422, {"code": "invalid_request", "message": message}) from None

        return validated


router = APIRouter(prefix="/api/v1/learning", route_class=LearningRoute)


@router.post("/syllabus", response_model=Syllabus)
def syllabus(request: SyllabusRequest):
    try:
        return generate_syllabus(request)
    except SyllabusError as exc:
        raise HTTPException(exc.status, {"code": exc.code, "message": str(exc)}) from None
    except Exception:
        raise HTTPException(500, {"code": "internal_error", "message": "Syllabus generation is unavailable."}) from None


@router.post("/custom-syllabus", response_model=CustomSyllabus)
def custom_syllabus(request: CustomRequest):
    try:
        return generate_custom(request)
    except SyllabusError as exc:
        raise HTTPException(exc.status, {"code": exc.code, "message": str(exc)}) from None
    except Exception:
        raise HTTPException(500, {"code": "internal_error", "message": "Course generation is unavailable."}) from None


@router.get("/videos")
def videos(q: str):
    query = q.strip()
    if not 1 <= len(query) <= 240:
        raise HTTPException(422, {"code": "invalid_query", "message": "Enter 1 to 240 search characters."})
    try:
        return discover(query)
    except SyllabusError as exc:
        raise HTTPException(exc.status, {"code": exc.code, "message": str(exc)}) from None
