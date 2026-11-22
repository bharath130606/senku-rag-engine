import os
from pathlib import Path

from dotenv import load_dotenv

# Resolve the project root directory.
BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from the project-root .env file.
load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL is missing. Check the project-root .env file."
    )