"""Resolve PostgreSQL connection strings for the app and CLI scripts."""

import os
from pathlib import Path

from dotenv import dotenv_values

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


def get_database_url(override: str | None = None) -> str:
    """Prefer exported settings, then fall back to the project .env file."""
    keys = (override, "DATABASE_URL") if override else ("DATABASE_URL",)

    for key in keys:
        value = os.environ.get(key)
        if value and value.strip():
            return value

    if ENV_FILE.is_file():
        settings = dotenv_values(ENV_FILE)
        for key in keys:
            value = settings.get(key)
            if value and value.strip():
                return value

    names = " or ".join(keys)
    raise RuntimeError(
        f"{names} is missing. Set it in the environment or project-root .env."
    )
