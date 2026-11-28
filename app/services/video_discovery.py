"""Explicit, bounded YouTube discovery. Keep credentials out of request URLs."""
import html
import json
import os
import re
from http.client import HTTPSConnection, HTTPException
from urllib.parse import urlencode

from dotenv import dotenv_values

from app.database_config import ENV_FILE
from app.services.syllabus_service import SyllabusError


def discover(query: str) -> list[dict[str, str]]:
    key = os.getenv("YOUTUBE_API_KEY")
    if key is None and ENV_FILE.is_file():
        key = dotenv_values(ENV_FILE).get("YOUTUBE_API_KEY")
    if not key:
        raise SyllabusError(503, "not_configured", "Video discovery is not configured.")
    params = {"q": query, "part": "snippet", "type": "video", "videoEmbeddable": "true",
              "videoSyndicated": "true", "maxResults": 5}
    conn = HTTPSConnection("www.googleapis.com", timeout=8)
    try:
        conn.request("GET", "/youtube/v3/search?" + urlencode(params), headers={"X-Goog-Api-Key": key})
        response = conn.getresponse()
        if response.status in (403, 429):
            raise SyllabusError(503, "discovery_limited", "Discovery is currently limited.")
        if response.status != 200:
            raise ValueError("Provider unavailable")
        raw = response.read(65537)
        if len(raw) > 65536:
            raise ValueError("Oversized response")
        items = json.loads(raw)["items"]
        if not isinstance(items, list) or len(items) > 5:
            raise ValueError("Invalid items")
        result = []
        for item in items:
            video_id = item["id"]["videoId"]
            title, channel = (item["snippet"][k] for k in ("title", "channelTitle"))
            if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id) or not all(
                isinstance(s, str) and s.strip() and len(s) <= 500 for s in (title, channel)
            ):
                raise ValueError("Invalid snippet")
            result.append({"video_id": video_id, "title": html.unescape(title), "channel": html.unescape(channel)})
        return result
    except TimeoutError:
        raise SyllabusError(504, "discovery_timeout", "Video discovery timed out.") from None
    except (HTTPException, OSError, ValueError, KeyError, TypeError):
        raise SyllabusError(502, "discovery_failed", "Video discovery is unavailable.") from None
    finally:
        conn.close()
