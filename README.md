# SENKU–Arizon (Orbit v2.0) — Context-Aware RAG Engine for Software Labour Market Analysis and Automated Upskilling Through Roadmap Generation

SENKU–Arizon compares a learner’s self-reported skills with historical software job postings, uses deterministic SQL analytics to rank gaps for a selected role and seniority, and explains the highest-priority gap using retrieved job evidence. Its Arizon Orbit v2.0 interface turns those recommendations into validated curricula with guided study, progress tracking, and a local AI tutor served over loopback.

![Python 3.10](https://img.shields.io/badge/Python-3.10-3776AB?style=flat-square) ![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square) ![React](https://img.shields.io/badge/React-087EA4?style=flat-square) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square) ![pgvector](https://img.shields.io/badge/pgvector-4169E1?style=flat-square) ![RAG](https://img.shields.io/badge/RAG-475569?style=flat-square) ![Ollama](https://img.shields.io/badge/Ollama-333333?style=flat-square) ![Playwright](https://img.shields.io/badge/Playwright-2E7D32?style=flat-square)

**Product Demo — 2-minute HD walkthrough:** Video link coming soon.

### Application Showcase

These Chromium renders show the implemented application using isolated browser test fixtures. Analysis values, course records, and tutor answers are illustrative fixture data. Live experimental results are reported below. [Browser-render evidence](docs/orbit-v2/README.md#f-browser-rendered-evidence)

![Arizon Orbit v2.0 — Home](docs/orbit-v2/images/atlas-monumental/home-1366.jpg)

![Skill Analyzer — Labour Market Intelligence](docs/orbit-v2/images/atlas-monumental/analyzer-1366.jpg)

![Course Workspace — Structured Upskilling](docs/orbit-v2/images/atlas-monumental/workspace-1920.jpg)

![Arizon AI Tutor — Local Learning Assistant](docs/orbit-v2/images/atlas-monumental/tutor-conversation-1920.jpg)

## Project overview

**SENKU** is the analytical and retrieval-augmented generation (RAG) engine. It matches reported skills to a canonical catalog, calculates demand in the selected role and seniority cohort, and ranks up to five missing skills. The SQL results determine the priorities. The language model explains the first-ranked gap using job evidence, and deterministic checks verify that its response preserves the selected skill, cohort, demand figures, and evidence references.

**Arizon Orbit v2.0** is the learning platform. It turns a roadmap skill into an ordered course. Learners can select lessons, complete topics, take an optional checkpoint, and claim a canonical skill from a roadmap course before reanalysis.

## Architecture

```mermaid
flowchart TD
    UI["Arizon Orbit v2.0 · React and TypeScript"] --> API["SENKU · FastAPI"]
    UI <--> Storage[("Browser-local learning records")]

    API --> Match["Exact accepted-catalog skill matching"]
    Match --> Gap["SQL cohort demand and skill-gap comparison"]
    Match --> DB[("PostgreSQL + pgvector")]
    Gap --> DB
    Gap --> Roadmap["Deterministic top-five roadmap"]
    Roadmap -->|"Demand, gaps and roadmap"| API
    Roadmap -->|"Highest-priority missing skill"| Embed["Normalized MiniLM query embedding · 384 dimensions"]

    API --> Syllabus["Roadmap syllabus · canonical skill lookup"]
    Syllabus --> DB
    Syllabus --> Embed
    Embed --> Evidence["Cohort-filtered cosine retrieval · one chunk per job"]
    Evidence --> DB
    Evidence --> Cloud["Shared Groq-first generation · Gemini fallback"]

    API --> Custom["Self-directed curriculum · learner input"]
    Custom --> Cloud
    Cloud --> Validate["Deterministic schema and applicable evidence checks"]
    Validate -->|"Validated explanation or curriculum"| API
    API -->|"Analysis and learning responses"| UI

    API --> Tutor["Local tutor service"]
    Tutor <-->|"Fixed loopback endpoint"| Ollama["Ollama · qwen2.5:7b"]
    Tutor -->|"Tutor response"| API
```

Roadmap syllabus retrieval also requires a canonical association between each retrieved posting and the course skill. Self-directed courses use learner input as their generation context.

## Technical evidence

The corpus counts and final regression and build results come from the author’s verified local checkpoint report. The accessibility row comes from the stored axe-core report and covers the recorded Chromium states. [Recorded accessibility scans](docs/orbit-v2/accessibility.json)

| Metric | Recorded result |
|---|---:|
| Filtered historical job postings | 31,248 |
| Role families | 7 |
| Seniority levels | 2 |
| Active canonical technical skills and concepts | 406 |
| Canonical job-skill associations | 322,865 |
| Embedded evidence chunks | 138,115 |
| Embedding dimensions | 384 |
| Learning roadmap | Up to 5 missing skills |
| Automated regression tests | 116/116 |
| Backend tests | 51/51 |
| Frontend Chromium tests | 65/65 |
| Accessibility scans | 0 axe-core violations across 20 recorded scans |
| Verified TypeScript errors | 0 |

- **Matching and demand.** Input uses exact normalized matching against accepted technical skills and technical concepts. Demand is the number of distinct cohort postings mentioning a skill divided by all postings in that cohort. The analyzer returns the top 30 skills by demand.
- **Roadmap.** Missing skills are ranked by distinct job demand with deterministic alphabetical tie-breaking. The roadmap selects up to five gaps. Ranks 1–3 receive P1 and ranks 4–5 receive P2.
- **Retrieval.** pgvector ranks normalized MiniLM embeddings by cosine distance. `DISTINCT ON (job_link)` keeps at most one evidence chunk per posting. The query sets `hnsw.ef_search = 100`. Confirming HNSW index execution requires a measured SQL plan.
- **Validation.** Analysis V1–V7 checks cover response structure, skill and cohort identity, demand metrics, and evidence references. Syllabus validation checks curriculum structure, ordered topics, checkpoint question structure, and evidence references for market-grounded courses.

## Cloud generation and observed latency

Analysis explanations and both curriculum flows use structured JSON generation at temperature 0.1. Each provider client has a 45-second timeout configured. The first response accepted by the applicable validator wins.

1. Groq — `qwen/qwen3.8-27b`
2. Groq — `openai/gpt-oss-120b`
3. Groq — `openai/gpt-oss-20b`
4. Gemini — `gemini-3.8-flash`
5. Gemini — `gemini-3.5-flash-lite`

Model-level rate limits and recognized context or token-limit responses allow fallback to the next candidate. Provider-wide authentication or permission errors skip the remaining models for that provider. If explanation generation fails, analysis still returns the demand, skill gaps, and roadmap with the explanation marked unavailable.

| Provider strategy | Reported live analysis duration |
|---|---:|
| Gemini-first baseline | 55.97 s |
| Groq-first — Run 1 | 4.77 s |
| Groq-first — Run 2 | 6.71 s |

The author’s baseline and two subsequent live traces showed approximately **88–91.5% lower latency** and **8.3–11.7× speedup**. Three traces are descriptive observations. A controlled benchmark would require repeated trials, and production latency remains unmeasured.

## Learning workspace and local tutor

Market-grounded roadmap courses and self-directed courses each contain **10–15 ordered topics**, **two or three takeaways per topic**, and an optional **three-question checkpoint**. Learners can choose YouTube lessons manually or use optional discovery through the official YouTube Data API. Course records and progress are stored in the browser. The roadmap workflow supports self-reported skill claims and reanalysis.

The tutor sends general and course-context conversations separately through FastAPI to Ollama `qwen2.5:7b` at the fixed endpoint `http://127.0.0.1:11434`. It uses bounded history and allows one inference at a time in the application worker. Ollama is the tutor’s sole inference provider. Tutor prompts use only the conversation and, in course mode, selected lesson context. Cloud curriculum generation and YouTube features require external connectivity.

Course suggestions fill the composer for explicit learner submission.

- Define this topic in one sentence.
- Explain this topic in one short paragraph.
- Give one brief practical example in 3–4 lines.
- List 3 common mistakes in one short line each.

## Dataset provenance

The corpus is a filtered historical subset of **31,248 postings** from asaniczka, “1.3M LinkedIn Jobs & Skills (2024),” Kaggle, 2024. The normal Git checkout excludes raw and processed data, the prepared database, and model weights. [Source dataset](https://www.kaggle.com/datasets/asaniczka/1-3m-linkedin-jobs-and-skills-2024)

## Local setup on Windows

### Prerequisites

- Python **3.10.0** in a prepared, compatible backend environment. Dependencies include FastAPI, Uvicorn, Pydantic, psycopg, pgvector, sentence-transformers, python-dotenv, Groq, google-genai, HTTPX, and typing-extensions. The backend tests also import NumPy and psycopg2 through the historical script coverage.
- Node.js `^20.19.0 || >=22.12.0`, as specified by the locked Vite toolchain.
- Docker running PostgreSQL with pgvector, the prepared `linkedin_2024` corpus, and authorized database access.
- A locally cached `sentence-transformers/all-MiniLM-L6-v2` model and at least one configured provider for cloud-generated content.
- Ollama with the verified `qwen2.5:7b` model for local tutoring, and Playwright Chromium for browser tests.

A clean-machine backend setup requires preparing the compatible Python environment and database artifacts separately. The checkout has no pinned backend dependency manifest or Docker Compose bootstrap.

### Clone and configure

The clone requires authorized repository access while the repository is private.

```powershell
git clone --branch exp/v2-sandbox https://github.com/bharath130606/senku-rag-engine.git
Set-Location senku-rag-engine
Copy-Item .env.example .env
```

Set the server-side values in the root `.env`. The following values are placeholders.

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST:PORT/DBNAME

GROQ_API_KEY=
GEMINI_API_KEY=
YOUTUBE_API_KEY=
```

`.env.example` includes `DATABASE_URL` and optional script and discovery settings. Add `GROQ_API_KEY` and/or `GEMINI_API_KEY` locally. `YOUTUBE_API_KEY` enables official discovery. Manual lesson selection works without it. `SENKU_DATABASE_URL` and `SENKU_DSN` are optional script-specific overrides.

Use a least-privilege read-only PostgreSQL account for runtime market queries. Use the prepared corpus for ordinary startup and keep PostgreSQL and the application services private. [Read-only database preflight](docs/arizon-phase3a-verification.md#launch-with-verified-read-only-access)

### Start FastAPI

From the repository root, use the prepared Python environment.

```powershell
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --no-proxy-headers
```

If your prepared Windows virtual environment is located at `.venv`, use its interpreter directly.

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --no-proxy-headers
```

Health endpoint is `http://127.0.0.1:8000/health`.

### Start Arizon

Run these commands from a second terminal at the repository root.

```powershell
Set-Location frontend
npm ci --legacy-peer-deps
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173`. Reopen the same browser origin and profile to access your saved learning records.

### Verify local Ollama

Install and run Ollama on the same machine. Check the installed and loaded models.

```powershell
ollama list
ollama ps
```

If `qwen2.5:7b` is absent, provision the required model and verify its identity before use. The tag can point to a different revision. Arizon checks the expected digest prefix `845dbda0ea48` when the daemon supplies a digest.

Apply these daemon-level settings to the account or service that launches Ollama, then verify them on that instance. Arizon does not manage the daemon or download models. [Windows Ollama verification](docs/arizon-phase3b-verification.md#verify-the-ollama-instance)

- `OLLAMA_HOST=127.0.0.1:11434`
- `OLLAMA_NO_CLOUD=1`
- `OLLAMA_NUM_PARALLEL=1`

## Testing and build

### Backend

Run from the repository root with Python 3.10.0 and the prepared dependencies.

```powershell
python -m compileall -q app scripts/grounded_explainer.py tests
python -m unittest discover -s tests -v
```

If the isolated test procedure needs `DATABASE_URL=dbname=unit_test`, set it in a dedicated test shell and close that shell after testing. [Isolated test procedure](docs/arizon-phase3a-verification.md#sync-and-run-the-isolated-suites)

### Frontend

Run from the `frontend` directory.

```powershell
npm ci --legacy-peer-deps
npx playwright install chromium
npx tsc -b --force
npm test
npm run build
```

`npm test` invokes the Node test runner, which launches Chromium through Playwright. Set `SENKU_TEST_CHROMIUM` to a system Chromium executable if needed. For optional accessibility reproduction, set `ARIZON_ORBIT_AXE` to a locally available axe-core script and `ARIZON_ORBIT_EVIDENCE` to a writable capture directory outside the checkout.

The author-reported final checkpoint passed **51 backend tests** and **65 frontend tests**, plus the TypeScript check and production build. The automated suites mock external integrations where appropriate. Live provider availability and answer accuracy require separate evaluation.

## Scope and limitations

- Market demand reflects the filtered 2024 corpus and is a historical snapshot. Exact catalog matching requires recognized terminology, so semantic synonyms are not automatically resolved.
- Skill claims and course completion are self-reported. Validation checks structure and evidence references, while factual accuracy and learner proficiency require independent assessment.
- Provider availability, model versions, and quotas affect cloud generation. Local CPU inference speed depends on hardware and prompt length.
- The application is designed for local, single-operator use. Complete live reproduction requires the prepared database and a compatible backend environment.
- Evaluation covers local regression checks, recorded accessibility scans, and a small set of live traces. A controlled learner study, employment-outcome evaluation, and statistically representative performance benchmark remain outside the capstone scope.

## Status and credits

SENKU–Arizon is a completed B.Tech capstone implementation. The locked implementation checkpoint is `4244df5` / `exp-arizon-v0.3.2`. [Implementation tag](https://github.com/bharath130606/senku-rag-engine/tree/exp-arizon-v0.3.2)

The project builds on asaniczka’s LinkedIn Jobs & Skills dataset and the work of the Python, FastAPI, React, TypeScript, Vite, PostgreSQL, pgvector, Sentence Transformers, Ollama, Playwright, and axe-core projects.
