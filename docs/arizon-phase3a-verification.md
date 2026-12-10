# Verify Arizon Phase 3A

## Sync and run the isolated suites

After human review and merge, open PowerShell in the parent of the existing experimental worktree. Use the operator's verified Python 3.10.0 virtual environment. Adjust only the executable path if that environment lives outside the worktree.

```powershell
Set-Location .\rag-mini-v2-sandbox
if ((git branch --show-current) -ne 'exp/v2-sandbox') { throw 'Expected the experimental worktree.' }
if (git status --porcelain) { throw 'Review the working tree before syncing.' }
git fetch origin
if ($LASTEXITCODE) { throw 'Fetch failed.' }
git merge-base --is-ancestor 1760686 origin/exp/v2-sandbox
if ($LASTEXITCODE) { throw 'Unexpected experimental history.' }
git merge --ff-only origin/exp/v2-sandbox
if ($LASTEXITCODE) { throw 'Fast-forward failed.' }
$repo = (Get-Location).Path
$py = Join-Path $repo '.venv\Scripts\python.exe'
& $py -c "import sys; print(sys.version); assert sys.version_info[:3] == (3,10,0)"
if ($LASTEXITCODE) { throw 'Use the verified Python 3.10.0 environment.' }
& $py -m compileall -q app scripts/grounded_explainer.py tests
if ($LASTEXITCODE) { throw 'Compile check failed.' }
# The existing analyzer resolves a DSN at import time. Use a dummy DSN for isolated tests.
$previousDsn = $env:DATABASE_URL
try {
    $env:DATABASE_URL = 'dbname=unit_test'
    & $py -c "import app.main, app.learning_routes, app.services.custom_syllabus, app.services.video_discovery"
    if ($LASTEXITCODE) { throw 'Backend import failed.' }
    & $py -m unittest discover -s tests -v
    if ($LASTEXITCODE) { throw 'Backend tests failed.' }
} finally { $env:DATABASE_URL = $previousDsn }
Push-Location frontend
try {
    npm ci --legacy-peer-deps
    if ($LASTEXITCODE) { throw 'Frontend install failed.' }
    npx playwright install chromium
    if ($LASTEXITCODE) { throw 'Chromium install failed.' }
    npx tsc -b --force
    if ($LASTEXITCODE) { throw 'TypeScript failed.' }
    npm test
    if ($LASTEXITCODE) { throw 'Browser tests failed.' }
    npm run build
    if ($LASTEXITCODE) { throw 'Build failed.' }
} finally { Pop-Location }
```

## Back up browser-local progress before opening Phase 3A

Using the previous app or a blank same-origin tab in the existing browser profile, run this in DevTools **before loading the new frontend**. Preserve the exact origin and port used by the learner. The downloaded JSON contains both raw records, including private learning goals if present. Store it locally.

```javascript
(() => {
  const keys = ["arizon.learning.v1", "arizon.learning.v2"];
  const backup = { origin: location.origin, savedAt: new Date().toISOString(),
    records: Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type: "application/json"}));
  const a = document.createElement("a");
  a.href = url;
  a.download = "arizon-learning-" + Date.now() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
})();
```

Open the backup file and check the origin and saved keys. A null entry means that version was absent. The retained v1 record captures progress at migration time. Later v2 activity exists only in v2. Use an isolated browser profile for recovery rehearsals.

## Launch with verified read-only access

In the same PowerShell session, use the approved experimental database name and read-only account. This preflight checks database identity, transaction mode, SELECT privileges and effective relation/column writes. The app uses the existing provider credentials and local embedding model for live market analysis.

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
# Optional in this process only. Skip the next four lines to use manual YouTube selection.
if ((Read-Host 'Configure optional YouTube discovery for this run? [y/N]') -eq 'y') {
    $secureKey = Read-Host 'YouTube Data API v3 key' -AsSecureString
    $env:YOUTUBE_API_KEY = [System.Net.NetworkCredential]::new('', $secureKey).Password
}
$timingFile = Join-Path $env:TEMP 'arizon-phase3a-local.log'
& $py -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --log-level info 2>&1 | Tee-Object -FilePath $timingFile
```

In a second PowerShell window, start Vite from the parent of the experimental worktree. Keep the learner's existing localhost or loopback origin consistent when opening the frontend.

```powershell
Set-Location .\rag-mini-v2-sandbox\frontend
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
if ((Invoke-RestMethod "$env:VITE_API_BASE_URL/health").status -ne 'healthy') { throw 'Backend health check failed.' }
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Inspect the local timing log during or after verification in another shell.

```powershell
Select-String -Path (Join-Path $env:TEMP 'arizon-phase3a-local.log') -Pattern 'senku\.timing|arizon\.syllabus\.timing|arizon\.custom_syllabus\.timing'
```

## Live acceptance sequence

Keep the browser Network panel open with Preserve log enabled. Record live outcomes and actual generation latency locally.

| Check | Action and expected result |
|---|---|
| A. Analyzer | Open Skill Analyzer. Submit AI_ML / Associate with Python, SQL, PyTorch, Git and Docker. Compare the displayed cohort, ordered recommendations, evidence and explanation status against the actual analyze response. Confirm the analysis stages in the log. |
| B. Migration | Compare v1 against the backup byte for byte. Inspect v2, open an existing enrollment and compare real topic IDs, quiz answers, claim dates, last topic, streak and activity count. Reload and check for zero syllabus requests on a valid cache. |
| C. Roadmap | Open an enrolled market-grounded course. Select a topic directly, use Previous and Next, inspect the Quick Cheat Sheet and cited evidence, and take the checkpoint. On a disposable course or test profile, complete the actual topics and use Claim Skill & Re-Analyze. Check the canonical skill, current target and single analysis request. |
| D. Manual video | Follow Find Videos on YouTube, choose an actual video, paste its URL and load it. Check the direct watch link, real player, topic-specific restoration on reload, replacement and removal. For restricted playback, open on YouTube or choose another video. Selection and playback should leave completion unchanged. |
| E. Optional discovery | With a server-side YouTube Data API v3 key, use Discover videos once. Inspect up to five actual candidates and select one. With the key absent, verify the direct search and URL form still work. |
| F. Custom generation | Enter Linux system administration, choose a level and optional goal, and submit. Record elapsed time and the total_custom_syllabus duration. Verify 10–15 ordered topics, 2–3 takeaways each, three checkpoint questions, self-directed origin, level and a cached preview. My Courses should receive the course only after Start Learning. |
| G. Custom learning | Finish a topic, switch lessons, reload, then resume from Home. Use the library origin filters, grade and retry the quiz, and inspect the consistency calendar. Complete Course and review it. Compare the analyzer profile and Network log before and after completion. |
| H. Recovery | Use isolated browser tests below for denied storage, interrupted/corrupt migration, failed generation, analysis retry, and unavailable playback. Preserve the live database and provider services. |

```powershell
Set-Location (Join-Path $repo 'frontend')
node --test --test-name-pattern="retry|failure|migration|player|storage|interrupted" tests/dashboard.test.mjs tests/learning.test.mjs
```

## Implementation and limits

- New API calls are `POST /api/v1/learning/custom-syllabus` and `GET /api/v1/learning/videos?q=…`. Custom requests accept a trimmed subject of 1–160 characters, a beginner/intermediate/advanced level and a goal of up to 500 characters. The server owns identity and grounding. The existing analyzer, health and roadmap syllabus wire contracts are unchanged.
- Custom and roadmap curricula share validated topic text, sequence, unique IDs/titles and checkpoint rules. The roadmap model additionally requires evidence references. Both use the bounded provider pipeline, which tries Groq before Gemini. Custom generation performs no retrieval or database operation. AI-generated material is not independently verified. Cloud generation can take time.
- The v1 record contains keyed syllabi and claims, an enrollment array with optional older summary-only entries, and dated activity credits. V2 keeps these collections and adds `lessonVideos`. Course keys are JSON arrays with explicit origin, normalized identity/context and schema version. A custom goal participates in identity. Migration remaps the course key inside credit IDs so a repeated action cannot receive new credit. The browser validates the candidate, writes under the learning lock, and rereads it. Storage failure retains usable session data and shows a warning.
- Completion, checkpoint answers and video choices are local to this browser profile and origin and can be edited by its user. Custom completion never claims a skill. A v1 rollback cannot include later v2 study.
- The official player loads lazily for a selected 11-character ID. Supported HTTPS URLs include watch, youtu.be, shorts and embed. Playback requires internet access and permission to embed. Search filters cannot guarantee playback. Official discovery is optional and subject to provider configuration and quota.
- Both tutor previews use `TutorPreview`. The shared workspace has the active course, origin, topic, objective and takeaways ready for Phase 3B. Phase 3A has no Ollama client, model inference, tutor API or conversation storage.
- Screenshots in `frontend/tests/screenshots` are generated using isolated synthetic fixtures. They illustrate layout only. The roadmap and custom workspace captures include the empty player and expanded takeaways.
