# Verify the Arizon learning engine locally

## Sync after the human merge

From the parent of the experimental Windows worktree, use PowerShell. These commands stop on a dirty worktree, an unexpected branch or a non-fast-forward update.

```powershell
Set-Location .\rag-mini-v2-sandbox
if ((git branch --show-current) -ne 'exp/v2-sandbox') { throw 'Expected exp/v2-sandbox.' }
if (git status --porcelain) { throw 'Review local changes before syncing.' }
git pull --ff-only origin exp/v2-sandbox
if ($LASTEXITCODE) { throw 'Fast-forward sync failed.' }
$repo = (Get-Location).Path
```

## Run the isolated regressions

Use the Python environment from the verified analyzer. The examples use a worktree-local Windows virtual environment. If the existing environment is elsewhere, set `$py` to its Python executable. Phase 2 adds no runtime dependencies. For a fresh Python 3.12 environment, the following installs the existing packages used by the app and tests at the versions used for cloud verification.

```powershell
$py = Join-Path $repo '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) {
    py -3.12 -m venv .venv
    if ($LASTEXITCODE) { throw 'Virtual environment creation failed.' }
    & $py -m pip install 'fastapi==0.165.0' 'pydantic==2.14.4' 'uvicorn==0.54.0' 'psycopg[binary]==3.3.9' 'psycopg2-binary==2.9.13' 'pgvector==0.5.1' 'python-dotenv==1.2.4' 'google-genai==3.6.1' 'groq==1.7.0' 'sentence-transformers==6.3.0' 'httpx==0.28.1'
    if ($LASTEXITCODE) { throw 'Dependency installation failed.' }
}
& $py -m compileall -q app scripts/grounded_explainer.py tests/test_syllabus.py
if ($LASTEXITCODE) { throw 'Backend compile check failed.' }
& $py -m unittest discover -s tests -v
if ($LASTEXITCODE) { throw 'Backend regression failed.' }
Set-Location (Join-Path $repo 'frontend')
npm ci --legacy-peer-deps
if ($LASTEXITCODE) { throw 'Frontend dependency installation failed.' }
npx playwright install chromium
if ($LASTEXITCODE) { throw 'Chromium installation failed.' }
npx tsc -b --force
if ($LASTEXITCODE) { throw 'TypeScript check failed.' }
npm test
if ($LASTEXITCODE) { throw 'Browser tests failed.' }
npm run build
if ($LASTEXITCODE) { throw 'Build failed.' }
Set-Location $repo
```

The automated suites mock database, provider and browser API traffic. They do not require provider keys, a running PostgreSQL server or a downloaded embedding model.

## Verify the live environment and start FastAPI

Use the operator-approved experimental database and its verified read-only login. Confirm the configured host and database through the existing protected configuration before connecting. Keep credentials out of the terminal output. The live service also needs its existing locally cached MiniLM model and existing provider configuration.

The preflight below uses the same database resolver as the service. It checks the configured database name before connecting, requires a read-only transaction, checks SELECT access and rejects effective write privileges on the four application relations. Run it and start the backend in the same PowerShell window.

```powershell
Set-Location $repo
$env:ARIZON_EXPECTED_DATABASE = Read-Host 'Approved experimental database name'
$env:PGOPTIONS = ($env:PGOPTIONS + ' -c default_transaction_read_only=on').Trim()
@'
import os
import sys
import psycopg
from psycopg.conninfo import conninfo_to_dict
from app.database_config import get_database_url

try:
    dsn = get_database_url()
    expected = os.environ["ARIZON_EXPECTED_DATABASE"].strip()
    if not expected or conninfo_to_dict(dsn).get("dbname") != expected:
        raise ValueError()
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        name, readonly = conn.execute("select current_database(), current_setting('transaction_read_only')").fetchone()
        if name != expected or readonly != "on":
            raise ValueError()
        for table in ("skill_phrase_catalog", "canonical_job_skills", "job_postings", "job_evidence_chunks"):
            relation = "linkedin_2024." + table
            readable, writable, writable_columns = conn.execute("""
                select has_table_privilege(current_user, %s, 'SELECT'),
                       has_table_privilege(current_user, %s, 'INSERT,UPDATE,DELETE,TRUNCATE'),
                       has_any_column_privilege(current_user, %s, 'INSERT,UPDATE')
            """, (relation, relation, relation)).fetchone()
            if not readable or writable or writable_columns:
                raise ValueError()
except Exception:
    sys.exit("Experimental database identity, read-only mode or privileges could not be verified.")
print("Verified the experimental connection and read-only access to the application relations.")
'@ | & $py -
if ($LASTEXITCODE) { throw 'Live verification stopped.' }
& $py -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --log-level info
```

In a second PowerShell window, start Vite from the parent of the worktree.

```powershell
Set-Location .\rag-mini-v2-sandbox\frontend
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
if ((Invoke-RestMethod "$env:VITE_API_BASE_URL/health").status -ne 'healthy') { throw 'FastAPI is unavailable.' }
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

## Manual verification

Use a fresh, dedicated browser profile at `http://127.0.0.1:5173`. Open DevTools Network and preserve the log. The backend terminal shows the existing `senku.timing` analysis events and separate `arizon.syllabus.timing` events with request ID, stage, status, attempt and duration in milliseconds.

| Test | Action and expected observation |
|---|---|
| A. Analyzer | Select AI / Machine Learning and Associate. Enter Python, SQL, PyTorch, Git and Docker. Replace the default PostgreSQL chip with SQL. Submit once and compare the cohort, matched skills, missing skills and demand against the actual unified response. |
| B. Cold syllabus | Start one genuinely recommended missing skill. Expect one POST to `/api/v1/learning/syllabus`. Record the Network duration and corresponding `total_syllabus` duration. Expect an elapsed timer, 10–15 ordered topics, two or three takeaways per topic, YouTube search links, three checkpoint questions and citations resolving to returned posting references. Confirm enrollment and cache creation. |
| C. Warm cache | Close and reopen the course. Reload, open My Courses and resume it again. Compare topic IDs and order. The Network log should show zero further syllabus requests for that context, and the backend should show no additional generation attempts. |
| D. Progress | Complete two topics. Check My Courses, the card ring, Resume Learning and the activity calendar. Reload, uncheck and recheck a credited topic. The progress count should follow the checkboxes, and the activity credit should remain unique. |
| E. Checkpoint | Choose one option per question and submit. Check the score out of three and each explanation. Reopen to see the stored attempt. Retry locally and verify zero additional analysis or syllabus requests. |
| F. Claim | For this functional test only, mark each remaining topic complete. Verify the claim unlocks at 100%. Check the target named beside the action and claim once. Inspect the single updated analysis request, the canonical skill in the profile and the actual response. Confirm the course is still in My Courses even if the recommendation disappears. |
| G. Recovery and mobile | Run the mocked failure cases below for malformed output, provider failure, failed re-analysis and blocked storage. At 390 × 844 open a curriculum, expand a topic and try the checkpoint. Verify keyboard focus stays in the drawer, Escape closes it and focus returns to the originating control. |

```powershell
# From frontend, with Vite stopped or running independently
node --test --test-name-pattern="retry|failure|malformed|storage|drawer" tests/learning.test.mjs tests/dashboard.test.mjs
```

To remove the test session, close the app's other tabs. In the dedicated test profile's DevTools Console on the experimental origin, run the following. This deletes only that profile's Arizon learning namespace. It includes the test enrollments, syllabi, activity and claims. Keep the namespace in any browser profile containing real learning history.

```javascript
localStorage.removeItem("arizon.learning.v1")
location.reload()
```

## Contract and storage

The syllabus POST accepts only `skill_name`, `target_role_family` and `target_seniority`. Success returns version 1, server-resolved course metadata, ordered topics, three checkpoint questions and bounded posting references. The client builds YouTube search links from a fixed HTTPS origin. Job excerpts guide market relevance. The AI-generated explanations and lessons have not undergone independent educational review.

The storage key is `arizon.learning.v1`. Course identity is the JSON tuple `[1, normalizedCanonicalSkill, roleFamily, seniority]`. The versioned record holds validated syllabi, enrolled course contexts and market snapshots, completed IDs, last active topics, timestamps, latest checkpoint answers and score, historical claims, and activity credits. Earlier Phase 1 enrollment records without cohort metadata stay visible in the library. Their original context cannot be inferred safely.

Opening a course can finish generating its syllabus after the drawer closes. A valid cache is reused across navigation and reload. Storage failures switch learning to session memory and display a warning. Browser storage is user-editable and device-specific. Completing a topic credits it once per course across its lifetime. Checkpoints credit at most one event per course per local calendar day. A streak through yesterday can continue today. A full day missed before today breaks the current streak.

Claiming adds a self-reported skill and runs the existing analyzer against the currently selected target. Quiz scores and local progress do not establish certified proficiency. Practice Lab and Course Exam are Coming Soon. Provider failures and variable latency remain possible.
