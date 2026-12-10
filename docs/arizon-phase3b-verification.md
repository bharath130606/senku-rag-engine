# Verify Arizon Phase 3B on Windows

## Sync and run the suites

After human review and merge, open PowerShell in the parent of the existing experimental worktree. Use the operator's existing Python 3.10.0 virtual environment.

```powershell
Set-Location .\rag-mini-v2-sandbox
if ((git branch --show-current) -ne 'exp/v2-sandbox') { throw 'Expected the experimental worktree.' }
if (git status --porcelain) { throw 'Review the working tree before syncing.' }
git fetch --no-tags origin refs/heads/exp/v2-sandbox:refs/remotes/origin/exp/v2-sandbox
if ($LASTEXITCODE) { throw 'Fetch failed.' }
git merge-base --is-ancestor 00d7f3ff1ee668022fdea720fc871d049bb0b5bd origin/exp/v2-sandbox
if ($LASTEXITCODE) { throw 'Unexpected experimental history.' }
git merge --ff-only origin/exp/v2-sandbox
if ($LASTEXITCODE) { throw 'Fast-forward failed.' }

$repo = (Get-Location).Path
$py = Join-Path $repo '.venv\Scripts\python.exe'
& $py -c "import sys; print(sys.version); assert sys.version_info[:3] == (3,10,0)"
if ($LASTEXITCODE) { throw 'Use the verified Python 3.10.0 environment.' }
& $py -c "import app.main, app.tutor_routes, app.schemas.tutor, app.services.ollama_tutor"
if ($LASTEXITCODE) { throw 'Backend import failed.' }
& $py -m unittest discover -s tests -v
if ($LASTEXITCODE) { throw 'Backend tests failed.' }
& $py -m compileall -q app scripts/grounded_explainer.py tests
if ($LASTEXITCODE) { throw 'Compile check failed.' }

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

The tutor uses HTTPX, which the existing Groq SDK already installs. HTTPX 0.28.1 supports Python 3.10 and is the version used for this integration. The automated suites use simulated Ollama and FastAPI responses. The Windows checks below verify the operator's actual daemon and model.

## Verify the Ollama instance

Apply these settings manually to the Windows account or service that launches Ollama. If the daemon is already running, use Ollama's normal Windows controls to apply the settings when convenient. Confirm the installed version supports the cloud-disable setting. The optional `disable_ollama_cloud` setting in Ollama's server configuration is another supported way to disable cloud features. Check the newest daemon startup evidence after applying the configuration. If this build emits no matching log marker, verify the setting with the installed Ollama version and run the disconnected-network check in H. Tutor status verifies installation and identity. [Ollama cloud-disable documentation](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)

```powershell
[Environment]::SetEnvironmentVariable('OLLAMA_HOST', '127.0.0.1:11434', 'User')
[Environment]::SetEnvironmentVariable('OLLAMA_NO_CLOUD', '1', 'User')
[Environment]::SetEnvironmentVariable('OLLAMA_NUM_PARALLEL', '1', 'User')

[Environment]::GetEnvironmentVariable('OLLAMA_HOST', 'User')
[Environment]::GetEnvironmentVariable('OLLAMA_NO_CLOUD', 'User')
[Environment]::GetEnvironmentVariable('OLLAMA_NUM_PARALLEL', 'User')
ollama --version
$serverSettings = Join-Path $env:USERPROFILE '.ollama\server.json'
if (Test-Path $serverSettings) {
    (Get-Content -Raw $serverSettings | ConvertFrom-Json).disable_ollama_cloud
}
$serverLog = Join-Path $env:LOCALAPPDATA 'Ollama\server.log'
if (Test-Path $serverLog) {
    Select-String -Path $serverLog -Pattern 'OLLAMA_NO_CLOUD[:=](true|1)|cloud (features )?(are )?disabled' |
        Select-Object -Last 3 | ForEach-Object { $_.Matches.Value }
}
ollama list
ollama ps
$listen = Get-NetTCPConnection -LocalPort 11434 -State Listen
$listen | Select-Object LocalAddress, LocalPort, OwningProcess
if (!$listen -or ($listen | Where-Object LocalAddress -ne '127.0.0.1')) {
    throw 'Expected Ollama to listen on IPv4 loopback only.'
}
$tags = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 5
$expected = $tags.models | Where-Object { $_.name -ceq 'qwen2.5:7b' }
$expected | Select-Object name, digest, size
if (!$expected) { throw 'The required model was not reported by Ollama.' }
if ($expected.digest -and (($expected.digest -replace '^sha256:', '') -notlike '845dbda0ea48*')) {
    throw 'Verify the installed model with the operator before tutoring.'
}
```

`ollama list` shows models on disk. `ollama ps` shows models currently loaded. The reported 4.7 GB is approximate disk size. Runtime memory depends on the model, hardware, and context. Use the existing installed model. Arizon performs no model downloads, substitutions, or daemon management. Keep Ollama and Arizon on this machine with loopback listeners and no public reverse proxy or tunnel.

## Launch FastAPI and Vite locally

From the experimental worktree, use the verified Python environment to start a single Uvicorn worker. The app can serve the tutor even when database or cloud credentials are absent. Use the Phase 3A read-only preflight before live market analysis and roadmap verification, and retain the existing approved provider settings. [Phase 3A read-only database verification](arizon-phase3a-verification.md#launch-with-verified-read-only-access)

```powershell
Set-Location $repo
$timingFile = Join-Path $env:TEMP 'arizon-phase3b-local.log'
& $py -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --no-proxy-headers --log-level info 2>&1 |
    Tee-Object -FilePath $timingFile
```

In a second PowerShell window opened in the parent of the experimental worktree, start Vite. Open the existing learner origin, either `http://localhost:5173` or `http://127.0.0.1:5173`, to retain that browser profile's course data.

```powershell
Set-Location .\rag-mini-v2-sandbox\frontend
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
if ((Invoke-RestMethod "$env:VITE_API_BASE_URL/health").status -ne 'healthy') { throw 'Backend health check failed.' }
Invoke-RestMethod "$env:VITE_API_BASE_URL/api/v1/tutor/status" -TimeoutSec 7
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Watch the timing logs in a third PowerShell window. Browser Network should show FastAPI tutor URLs only during tutoring. The FastAPI process is responsible for the loopback connection to Ollama.

```powershell
Get-Content (Join-Path $env:TEMP 'arizon-phase3b-local.log') -Wait |
    Select-String -Pattern 'arizon\.tutor\.timing|senku\.timing|arizon\.syllabus\.timing|arizon\.custom_syllabus\.timing'
```

## Live smoke tests

| Check | Action and expected evidence |
| --- | --- |
| A. Availability | Compare `ollama list`, `ollama ps`, `/api/tags`, and FastAPI tutor status. Refresh from the tutor. Ready indicates that the daemon reported the expected installed model. Watch `ollama ps` to confirm an availability check leaves model residency alone. |
| B. Standalone | Ask “Explain Python decorators in three short sentences.” Check for a real answer, measured elapsed time, and a matching request ID in `arizon.tutor.timing`. Ask a follow-up and inspect the bounded history in the FastAPI request. |
| C. Roadmap | Open an existing roadmap course and choose “Define this topic in one sentence.” Verify that the composer contains the full prompt and selecting it creates no request. Select Send, then compare the course identity, origin, topic, learning objective, and takeaways in the browser request with the cached syllabus. Check that the course reopens without generating a syllabus and tutoring produces only tutor traffic. |
| D. Custom | Repeat C with a cached Wish Course. Verify the custom origin and active topic. |
| E. Isolation | Ask in topic A and topic B, then return to A. Check that A restores its own conversation. Open the standalone tutor to verify it has its own history. Clear one conversation and verify the others are still available. Reload and check that tutor conversations reset. |
| F. Slow request | Ask a longer study question. Observe elapsed time and the long-wait message at 20 seconds. Select Stop waiting, then refresh status. If the backend is still busy, wait for it to finish before retrying. Avoid intentionally overloading the machine. |
| G. Offline and missing | Verify the missing-model path with the mocked suite. Keep the installed model. If appropriate, temporarily stop Ollama using its Windows controls, check the offline state and verify that the tutor issues no cloud request, then restore Ollama manually. |
| H. Local inference | With all three processes running, temporarily disconnect external networking while keeping loopback up. Ask a fresh standalone question or use a cached course. Verify a genuine answer and the expected loopback path. Leave uncached syllabus generation and new YouTube playback for after reconnecting. The offline check demonstrates local generation for the tested configuration, while daemon-wide external network behavior requires inspecting the applied settings and any local firewall or traffic observations. Restore networking. |
| I. Timing | Let the model become cold naturally and check `ollama ps`. Ask a short question, repeat it warm, ask a warm contextual question, then ask a short follow-up. Record measured time and available Ollama timing fields. Use the prior 15.45-second cold result as historical context. |
| J. Regression | With approved read-only PostgreSQL access and existing providers, verify Skill Analyzer, roadmap syllabus, Wish Course generation, cached course reopening, YouTube selection, topic completion, checkpoint, Resume Learning and Claim Skill & Re-Analyze. Compare existing `arizon.learning.v2` and the retained v1 snapshot. Tutor questions should create no learning credits, completions, video changes, or claims. |

Record the observed results locally.

| Run | Browser elapsed | Backend ms | Load ms | Prompt ms | Generation ms | Output tokens | Tokens/s | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Cold short question | | | | | | | | |
| Warm same question | | | | | | | | |
| Warm course question | | | | | | | | |
| Warm follow-up | | | | | | | | |

Ollama durations arrive in nanoseconds and are converted to milliseconds. Tokens per second use the generation duration and output token count. Total backend duration includes Ollama work and application overhead. Internal stages and totals can overlap. Leave absent measurements blank.

## Contracts and operating limits

- `GET /api/v1/tutor/status` uses `GET /api/tags`. It returns `ready`, `offline`, `model_missing`, `busy`, or `unavailable`, plus the fixed provider and model, a local-only flag, and the application busy state. Installation status and metadata appear when known. A digest that differs from `845dbda0ea48` is surfaced and blocks generation. Availability checks are manual in both tutor views.
- `POST /api/v1/tutor/chat` accepts `general` with no context or `course` with the selected cached syllabus context. Pydantic forbids unknown fields. JSON bodies are capped at 64 KiB. Questions are 1–1,500 characters. Course/topic titles are capped at 200, the syllabus objective and each of two to three takeaways at 700, and histories at three complete turns and 2,000 characters. The local course key may contain up to 4,100 characters and the topic ID up to 48. Identifiers stay out of the model prompt.
- The prompt budget is 6,000 characters and 8,000 UTF-8 bytes, including estimated wrapper overhead. The backend drops the oldest complete turns first. If the question and course context still exceed the budget, it asks the learner to shorten the question. These limits approximate model usage. Ollama receives a 4,096-token context, 512-token generation allowance, temperature 0.3 and five-minute keep-alive.
- The dedicated HTTPX client makes requests to `http://127.0.0.1:11434` with environment proxy handling and redirects disabled. It sends the fixed model `qwen2.5:7b` and no caller credentials or tools. Status has a five-second overall deadline. Chat has a 180-second overall deadline, including the model-list check, and the browser waits up to 190 seconds. Connection timeout is 2.5 seconds. Every retry is learner-initiated.
- A successful response includes the answer, measured duration, correlation ID, truncation flag, and finish reason when available. Error responses have a stable `detail.code` and a sanitized message. Invalid requests use 422, with 413/415 for body size and media type. Competing submissions use 429. Offline, missing-model, and status-service failures use 503. Failed or invalid chat responses and model mismatch use 502. Inference timeout uses 504.
- The concurrency gate covers both modes in one FastAPI process. Stop waiting and navigation abort the browser request and discard its eventual result. The backend keeps the gate while the existing HTTP exchange is active. At the application deadline it closes the upstream HTTP exchange and releases the gate after transport cleanup. Ollama can still be unwinding after socket closure. The in-process gate covers Arizon traffic to this worker. `OLLAMA_NUM_PARALLEL=1` serializes daemon generation, including independent clients.
- Chats are bounded in memory to 32 conversations and eight completed exchanges per conversation. Reload clears chats. Course and topic switches restore their session histories. Tutor usage leaves learning records and activity alone.
- Responses appear when non-streaming generation completes. Speed depends on the local hardware and context length. Model answers can be inaccurate. The tutor has no transcript access. Existing analyzer and syllabus features use their existing cloud providers. YouTube playback needs internet.

## Mocked visual verification

The Chromium suite checks standalone and embedded layouts at 1440×900, 1366×768, 1024×768, and 390×844. The screenshots use synthetic device-local test data and simulated tutor responses. The pending screenshot advances the browser test clock. [Phase 3B screenshots](../frontend/tests/screenshots/tutor)

```powershell
Set-Location (Join-Path $repo 'frontend')
$env:ARIZON_TUTOR_SCREENSHOTS = Join-Path $env:TEMP 'arizon-phase3b-screenshots'
node --test tests/tutor.test.mjs
Remove-Item Env:ARIZON_TUTOR_SCREENSHOTS
```
