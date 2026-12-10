# Arizon Orbit v2.0

Session 004 · ARIZON-UDS-002 · Experimental design review

## A. Executive summary

The implementation covers all eight approved design groups, including both Coming Soon destinations. The experimental build contains the Eclipse identities, local display fonts, Midnight Atlas materials, responsive navigation and page-specific workstations. Reviewed layouts use the existing learner records, analysis results and tutor state. Final visual acceptance and live integration acceptance belong to the operator’s local review.

## B. Repository integrity

| Reference | Verified value |
|---|---|
| Experimental starting branch | `exp/v2-sandbox` at `57190fb89d2b8021a0f2a17e91357400f7164f46` |
| Development branch | `codex/session-004-arizon-orbit-v2` |
| Implementation commit | `36a51b499cb94443fca5148ce70b82c313f50885` |
| Draft PR base | `exp/v2-sandbox` |
| Experimental rollback tag | `exp-arizon-v0.2` peels to `57190fb89d2b8021a0f2a17e91357400f7164f46` |
| Frozen branch and tag | `main` and `v1.0-college-review-safe` both resolve to `4d6b7e43f3e31d232b12f7f43333087afe5cd7fd` |

The cloud checkout initially pointed at the college revision. Work began on a new task branch after fetching and verifying the experimental branch and both annotated tags. The implementation commit contains frontend source, brand assets, font licenses and tests. The review commit adds these captures and measurements.

## C. Design system

- **Eclipse Aurora and Prism** share the specified architectural A, rear arc, 11-unit clearance mask, foreground arc and 28° inclination. The two color identities retain the Ice Mint satellite. Prism uses silver-blue and lilac facets. A path-based uppercase wordmark renders without waiting for a font. The small icon adjusts stroke clearance at 32px and below. The single-ink asset keeps the satellite silhouette for monochrome reproduction. [Icon sizes](images/favicon-sizes.png) · [Single-ink asset](../../frontend/public/eclipse-monochrome.svg)
- **Atlas Monumental** uses local Roboto Condensed Bold for display. One variable Inter WOFF2 provides the body and display cuts with weight 100–900 and an optical-size axis of 14–32. Headings select optical size 32. System monospace supplies the 14px code face. Both distributed font files came from Fontsource 5.3.0 under SIL OFL 1.1. [Inter notice](../../frontend/public/fonts/Inter-OFL.txt) · [Roboto Condensed notice](../../frontend/public/fonts/Roboto-Condensed-OFL.txt)
- **Midnight Atlas** defines the canvas, opaque reading surfaces, elevated cards, floating menus and signature panels in shared CSS. Feature accents identify destinations. Cyan identifies primary actions, amber and lilac distinguish priorities, and course completion has its own progress treatment. [Shared tokens and controls](../../frontend/src/index.css)
- **Floating Capsule and motion** use the existing navigation, history, focus trap and sidebar preference. Navigation occupies its own desktop column. The 240px sidebar, 72px rail and mobile drawer share the same destination order. Container queries recompose content independently of the viewport thresholds. Measured styles include a 400ms hero entrance, 320ms capsule transition, 260ms gateway lift of 3px, and 100ms press transform. Reduced motion disables animation and transitions.

## D. Page results

| Design group | Composition and functionality |
|---|---|
| Home | A full-width Eclipse Prism hero leads into Resume Learning, an eight-week binary calendar and three illustrated gateways. The resume ring uses the most recently studied incomplete course and the existing next-topic helper. View All, My Courses, recent courses and the empty discovery path remain accessible. |
| Skill Analyzer | A side console on wide workstations becomes a horizontal or stacked form. The submitted profile snapshot is labeled. Metrics, absolute demand tracks, matched/missing/unmatched groups, ordered recommendations and the grounded explanation retain their source values and identifiers. The mounted analyzer retains drafts, pending requests and elapsed time across navigation. |
| Course Generator | A lilac curriculum-plane illustration sits beside the creation console on wide screens. Saved blueprints show the actual subject, level, topic count, checkpoint and complete expandable curriculum. The existing generation job, retry, cache and explicit enrollment drive every action. |
| My Courses | Identity-derived Knowledge Series covers appear in four-column, three-column, horizontal and single-column layouts. A linear meter uses actual completed topics. Pending syllabi, recorded claims, legacy context and all five filters retain their original meaning. |
| Course Workspace | A height-bounded sticky curriculum has its own scroll area. Available width selects a three-region workstation, side-by-side video and reading, stacked cinema, or expandable curriculum. The single player and contextual tutor survive reflow. The lesson objective, cheat sheet, media selection, checkpoint, reversible completion and origin-specific finish or claim actions remain available. |
| AI Tutor | A mint four-point star introduces the standalone welcome. The active transcript uses opaque reading panels, 17px prose, 1.65 line height and locally scrollable code. One composer and model-status control adapt to width. The counter uses trimmed Unicode characters. Contextual prompts fill the composer for review or editing before submission. History is isolated per conversation, with a timer and controls to stop, refresh, retry and copy. |
| Role Roadmaps | A Solar Pathfinder banner shows the analyzed target and recommendation count. Each informational step keeps server order, two-decimal demand, numerator, denominator, absolute track and returned priority. The banner displays a shared posting count when the denominators agree. Return to analyzer and the two empty states use the existing analysis lifecycle. |
| Practice Arena and Assessments | The centered Forge Atlas and Prism Verification monuments display the approved headlines, neutral Coming Soon labels, original descriptions and working analyzer actions at every width. The existing lesson Mini Checkpoint remains available in its course. |

## E. Verification

| Check | Result |
|---|---|
| Starting checkpoint | 49 backend tests and 54 frontend tests passed. The baseline production build passed. |
| Final backend | 49/49 passed on CPython 3.10.0. The same 49 passed on the supplied CPython 3.12.14 environment. Python 3.10.0 compilation passed. |
| Final frontend | 63/63 passed in Chromium 156.0.8078.79 using Playwright 1.65.1. The original 54 tests ran alongside nine new tests. The backend and frontend suites cover 112 distinct test cases. |
| TypeScript and production build | Forced TypeScript project build and Vite 8.3.5 production build passed. |
| Responsive coverage | Ten review states × seven viewports, including 2560×1440, 1920×1080, 1366×768, 1280×720, 768×1024, 390×844 and 320×568. Every measured document fit horizontally. Additional tests straddle navigation, library, generator, analyzer, workspace, tutor and roadmap breakpoints. |
| Keyboard, focus and accessibility | axe-core 4.14.1 reported zero violations in 20 desktop/mobile scans with WCAG A/AA tags through 2.2. Keyboard checks exercised drawer focus trapping and return, lesson focus, the scrollable dock and actionable controls. Native Chromium zoom at 100%, 200% and 400% yielded 1280, 640 and 320 CSS pixels. All nine destinations reflowed without document overflow. |
| Contrast | Sampled rendered Home and navigation text ranged from 7.09:1 to 11.07:1. The large lilac headline measured 8.88:1. The generator input edge measured 4.46:1 against its panel. Its 2px focus outline with a 3px offset measured 14.20:1. |
| Regression details | New assertions cover absolute demand and mixed denominators, zero-progress and legacy filters, genuine eight-week activity, unique vector IDs, layout thresholds, a scrolled curriculum, mounted player identity, pending tutor requests, Unicode validation, transcript auto-follow, clipboard success and its fallback. |
| Lint | The repository’s `npm run lint` exits before checking source on both the starting and final trees. The installed `typescript-eslint@8.72.1` rejects the repository’s TypeScript 7.0.2. |

The original visual expectations for the white Resume Learning background, panel label, welcome headline and model label were updated to the approved values. The old learning and request assertions still run. The presentation check also asserts the actual resume count.

The backend commands used each Python environment from the repository root. The frontend commands used the repository toolchain and system Chromium.

```sh
python -m unittest discover -s tests -v
python -m compileall -q app scripts/grounded_explainer.py tests
cd frontend
npx --no-install tsc -b --force
npm run build
SENKU_TEST_CHROMIUM=/usr/bin/chromium npm test
npm run lint
```

For the full capture and accessibility pass, point the two optional variables at a writable capture directory and a local copy of axe-core 4.14.1. The normal browser suite uses the project’s existing dependencies.

```sh
SENKU_TEST_CHROMIUM=/usr/bin/chromium \
ARIZON_ORBIT_EVIDENCE=/tmp/arizon-orbit-review \
ARIZON_ORBIT_AXE=/path/to/axe.min.js npm test
```

### Production measurements

Vite’s decimal kilobytes are shown as raw / gzip. Font files are WOFF2 on disk.

| Output | Experimental checkpoint | Orbit v2.0 | Difference |
|---|---:|---:|---:|
| HTML | 0.70 / 0.42 kB | 0.81 / 0.47 kB | +0.11 / +0.05 kB |
| JavaScript, including inline SVG | 306.59 / 94.02 kB | 318.56 / 97.85 kB | +11.97 / +3.83 kB |
| CSS | 39.81 / 9.03 kB | 49.18 / 11.31 kB | +9.37 / +2.28 kB |
| Local fonts | 0 | Inter 72,920 B + Roboto Condensed 21,128 B | +94,048 B |

The favicon grew from 398 B to 950 B. The optional single-ink SVG is 747 B and the two license notices total 8,909 B. The Home capture fetched each font once from the application origin. Fonts and vector artwork add no third-party requests.

Six fresh browser contexts per build loaded Home from loopback static servers at 1366×768 with reduced motion. Visit order alternated between builds. Median first contentful paint was 248 ms at the checkpoint and 356 ms in Orbit, a measured 108 ms increase on this machine. These samples measure local first paint. Device GPU frame rate, real-network latency and learner hardware remain unmeasured. [Raw measurements](measurements.json) · [Automated accessibility results](accessibility.json)

The measurement script takes the two built `dist` directories. It uses Node for the test fixture and Python Playwright and Pillow for browser zoom, sampled contrast, motion and first paint. The recorded run used Python Playwright 1.62.0 and Pillow 13.0.0.

```sh
python docs/orbit-v2/measure.py --baseline /path/to/checkpoint/frontend/dist --candidate frontend/dist --chromium /usr/bin/chromium --out /tmp/arizon-orbit-measurements
```

## F. Browser-rendered evidence

The images show the implemented application in Chromium. Analysis values, course records, the four activity days, successful model status and the tutor answer come from isolated test fixtures anchored to June 15, 2026. The workspace shows a genuine empty player state for the selected fixture topic. [Fixtures](../../frontend/tests/fixtures/orbit.mjs)

| Screen | Desktop | Additional views |
|---|---|---|
| Home | [Populated Home](images/home-1920.jpg) | [Laptop](images/home-1366.jpg) · [Mobile](images/home-390.jpg) |
| Skill Analyzer | [Profile, metrics and pathway](images/analyzer-1920.jpg) | [Demand and skill gaps](images/analyzer-demand.jpg) · [Grounded evidence](images/analyzer-evidence.jpg) |
| Course Generator | [Creation console and blueprint](images/generator-1920.jpg) | [Laptop](images/generator-1366.jpg) |
| My Courses | [Library with roadmap, custom and legacy records](images/library-1920.jpg) | |
| Course Workspace | [Three-region workstation](images/workspace-1920.jpg) | [Laptop](images/workspace-1366.jpg) · [Scrolled dock](images/workspace-dock-1366.jpg) · [Tablet](images/workspace-768.jpg) · [Mobile](images/workspace-390.jpg) |
| AI Tutor | [Welcome](images/tutor-welcome-1920.jpg) · [Active conversation](images/tutor-conversation-1920.jpg) | [Mobile conversation](images/tutor-conversation-390.jpg) |
| Role Roadmaps | [Populated pathway](images/roadmaps-1920.jpg) | [Mobile](images/roadmaps-390.jpg) |
| Coming Soon | [Practice Arena](images/practice-1920.jpg) · [Assessments](images/assessments-1920.jpg) | |

## G. Functional preservation

Git comparison against `57190fb` verified byte-identical backend code, database scripts, API schemas, frontend services and types, route helpers, state providers, learning storage, package manifest and lockfile. The browser tests exercised analysis validation and failures, partial success, original recommendation order, cached and custom courses, explicit enrollment, local migrations, completion reversal, checkpoint scoring and the existing single reanalysis on claim.

Mocked media tests exercised supported manual URLs, selection, saved IDs, provider failure, direct search, embed errors and recovery. Mocked tutor tests exercised local-only transport rules, model identity, general and topic-specific conversations, pending responses, timeout, stop, refresh, truncation, retry, safe answer rendering and copy. Resizing during an outstanding contextual question kept the same iframe and produced one chat request. The application continues to use `arizon.learning.v2` and the original timing loggers.

## H. Limits and implementation decisions

- A real FastAPI loopback status request returned HTTP 200 with `offline` for `qwen2.5:7b`. The discovery endpoint returned HTTP 503 with `not_configured`. Successful local inference, official search results and actual YouTube playback require the operator’s configured machine. Live PostgreSQL analysis and Gemini/Groq generation were outside these fixture runs.
- The original manual video parser accepts supported HTTPS YouTube URLs and stores their validated IDs. The brief also mentions bare IDs. The implementation preserves the existing URL input contract.
- Inter’s optical-size axis supplies the display face, and system monospace supplies code. The default lint toolchain issue and the measured first-paint cost are recorded above.
- The responsive and accessibility results cover the tested Chromium states. Safari, Firefox, physical mobile keyboards and assistive-technology sessions remain open acceptance items. WCAG certification and performance on learner hardware remain unverified.

## I. Local acceptance checklist

Create a review worktree from the task branch. Use the existing verified local backend environment and the same browser profile, hostname and port that hold the learner’s records.

```sh
git fetch --no-tags origin refs/heads/codex/session-004-arizon-orbit-v2:refs/remotes/origin/codex/session-004-arizon-orbit-v2
git worktree add --detach ../arizon-orbit-review origin/codex/session-004-arizon-orbit-v2
cd ../arizon-orbit-review
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --no-proxy-headers
```

In a second terminal, run `npm ci --legacy-peer-deps` and `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` from that worktree’s `frontend` directory. For live market and tutor prerequisites, the repository includes the existing local verification procedures. [Read-only market configuration](../arizon-phase3a-verification.md#launch-with-verified-read-only-access) · [Local Ollama verification](../arizon-phase3b-verification.md#verify-the-ollama-instance)

1. Open Home, My Courses and an existing course. Compare the resume topic, completed counts, claimed skills and consistency calendar with the learner’s stored records. Inspect all destinations with expanded navigation, the rail, the drawer and increased browser zoom.
2. Analyze a profile against the configured read-only cohort. Compare the submitted skills, counts, two-decimal demand, five returned priorities where present, grounded evidence and roadmap order. Navigate away during a request and return.
3. Generate a custom course, review every topic before enrollment, then open it from the library. Reopen a cached roadmap course and exercise all five library filters.
4. Scroll a long lesson at laptop width while using the curriculum. On mobile, expand it and select the last lesson or checkpoint. Select and replace a YouTube URL, use official discovery with the existing key, try the direct search link, reload, and verify the selected video for its topic.
5. Mark and unmark a topic, submit and retry the three-question checkpoint, and complete a custom course. On a completed roadmap course, verify one canonical skill claim and one reanalysis.
6. With the installed `qwen2.5:7b`, refresh status, ask a standalone and a topic question and switch between them. Check the actual answer, time, copy, stop/refresh/retry and transcript scrolling.
7. Run `git ls-remote origin refs/heads/main refs/heads/exp/v2-sandbox 'refs/tags/v1.0-college-review-safe^{}' 'refs/tags/exp-arizon-v0.2^{}'` and compare the four commits with section B before accepting the draft.
