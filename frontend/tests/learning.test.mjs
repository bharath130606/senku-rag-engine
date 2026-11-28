import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright";
import { generated, notRequired } from "./fixtures/analysis.mjs";
import { syllabusFor } from "./fixtures/syllabus.mjs";

let server, browser, origin;
const key = "arizon.learning.v2";
before(async () => {
  server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
  await server.listen();
  origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({ executablePath: process.env.SENKU_TEST_CHROMIUM });
});
after(async () => { await browser?.close(); await server?.close(); });

async function session(t, { syllabus, analysis, init, viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block" });
  const page = await context.newPage();
  t.after(() => context.close());
  page.setDefaultTimeout(7000);
  const calls = { analysis: [], syllabus: [], external: [] };
  if (init) await page.addInitScript(init);
  await page.route("**/*", r => {
    if (r.request().url().startsWith(origin)) return r.continue();
    calls.external.push(r.request().url());
    return r.abort();
  });
  await page.route("**/api/v1/analyze", r => {
    calls.analysis.push(r.request().postDataJSON());
    return analysis ? analysis(r, calls) : r.fulfill({ json: generated });
  });
  await page.route("**/api/v1/learning/syllabus", r => {
    const data = r.request().postDataJSON();
    calls.syllabus.push(data);
    return syllabus ? syllabus(r, data, calls) : r.fulfill({ json: syllabusFor(data) });
  });
  await page.goto(origin + "#analyzer");
  await page.getByRole("button", { name: "Analyze skills" }).click();
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  assert.equal(calls.syllabus.length, 0);
  return { page, calls };
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const workspace = p => p.getByRole("region", { name: /learning workspace$/ });
const start = (p, skill = "SQL") => button(p, "Start learning · " + skill).click();
const nav = (p, name) => p.getByRole("navigation").getByRole("link", { name, exact: true }).click();
const ready = p => workspace(p).getByRole("heading", { name: "Course curriculum" }).waitFor();
const stored = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
async function close(p) {
  await button(workspace(p), "← Back to courses").click();
  await workspace(p).waitFor({ state: "detached" });
}
async function complete(p, index) {
  const topic = workspace(p).locator(".study-topics > li").nth(index);
  const toggle = topic.getByRole("button");
  if (await toggle.getAttribute("aria-current") !== "step") await toggle.click();
  await workspace(p).getByRole("checkbox").check();
}
async function shot(surface, name) {
  if (process.env.ARIZON_CAPTURE_SCREENSHOTS === "1") await surface.screenshot({
    path: fileURLToPath(new URL("./screenshots/" + name + ".png", import.meta.url)), animations: "disabled",
  });
}

test("an explicit start enrolls, validates, caches and resumes the same course after reload", async t => {
  const { page, calls } = await session(t);
  const opener = button(page, "Start learning · SQL");
  await opener.click();
  await ready(page);
  assert.deepEqual(calls.syllabus, [{ skill_name: "SQL", target_role_family: "AI_ML", target_seniority: "Associate" }]);
  const d = workspace(page);
  const topic = d.locator(".lesson-main");
  assert.equal(await d.locator('button[aria-current="step"]').count(), 1);
  assert.match(await topic.innerText(), /Identify the columns and rows/);
  assert.match(await topic.innerText(), /Quick Cheat Sheet/);
  const video = topic.getByRole("link", { name: "Find Videos on YouTube" });
  assert.equal(await video.getAttribute("href"), "https://www.youtube.com/results?search_query=" + encodeURIComponent(calls.syllabus[0].skill_name + " Read a relational table & examples"));
  assert.match(await video.getAttribute("rel"), /noopener noreferrer/);
  assert.equal(await video.getAttribute("target"), "_blank");
  assert.equal(await topic.getByRole("checkbox").isChecked(), false);
  assert.equal(await button(d, "Claim Skill & Re-Analyze").isDisabled(), true);
  assert.match(await d.innerText(), /Practice Lab\s+Coming Soon\s+Course Exam\s+Coming Soon/);
  await d.getByText("Market evidence (1)", { exact: true }).click();
  assert.match(await d.innerText(), /test-posting/);
  await complete(page, 0);
  await topic.getByRole("checkbox").uncheck();
  await complete(page, 0);
  await complete(page, 1);
  await page.keyboard.press("Escape");
  await d.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Resume learning · SQL");
  await nav(page, "Home");
  const hero = page.getByRole("region", { name: "Resume learning" });
  assert.match(await hero.innerText(), /2 of 10 topics complete/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "learning-home");
  await button(hero, "Resume learning").click();
  await ready(page);
  assert.equal(await d.getByRole("button", { name: /Filter a result set/ }).getAttribute("aria-current"), "step");
  await close(page);
  await nav(page, "My Courses");
  await shot(page, "learning-library");
  await page.reload();
  const library = page.getByRole("list", { name: "Enrolled courses" });
  assert.match(await library.innerText(), /2 of 10 topics complete/);
  await button(library, "Resume learning").click();
  await ready(page);
  assert.equal(await d.getByRole("progressbar").getAttribute("value"), "2");
  assert.equal((await stored(page)).activity.length, 2);
  assert.equal(calls.syllabus.length, 1);
  assert.equal(calls.analysis.length, 1);
  assert.deepEqual(calls.external, []);
});

test("in-flight deduplication and keyed results survive closure and course switching", async t => {
  const pending = new Map();
  const { page, calls } = await session(t, { syllabus: (r, data) => { pending.set(data.skill_name, r); } });
  await start(page);
  await workspace(page).getByRole("timer").waitFor();
  await close(page);
  await button(page, "Resume learning · SQL").click();
  await workspace(page).getByRole("timer").waitFor();
  await close(page);
  const second = generated.roadmap.items[1].skill;
  await Promise.all([page.waitForRequest(r => r.url().endsWith("/learning/syllabus") && r.postDataJSON().skill_name === second), start(page, second)]);
  await workspace(page).getByRole("timer").waitFor();
  assert.equal(calls.syllabus.length, 2);
  await pending.get("SQL").fulfill({ json: syllabusFor(calls.syllabus[0]) });
  await page.waitForFunction(k => Object.keys(JSON.parse(localStorage.getItem(k)).syllabi).length === 1, key);
  assert.match(await workspace(page).innerText(), /Generating your syllabus/);
  const different = syllabusFor(calls.syllabus[1]);
  different.topics[0].title = "Build a pipeline";
  await pending.get(second).fulfill({ json: different });
  await ready(page);
  assert.equal(await workspace(page).getByRole("button", { name: /Build a pipeline/ }).count(), 1);
  await close(page);
  await button(page, "Resume learning · SQL").click();
  await ready(page);
  assert.equal(await workspace(page).getByRole("button", { name: /Build a pipeline/ }).count(), 0);
  assert.equal(calls.syllabus.length, 2);
});

test("invalid identity, malformed syllabus and provider failure need explicit retry", async t => {
  const { page, calls } = await session(t, { syllabus: (r, data, c) => {
    const response = syllabusFor(data);
    switch (c.syllabus.length) {
      case 1: response.course.target_role_family = "DATA"; break;
      case 2: response.topics[0].evidence_ids = ["E999"]; break;
      case 3: return r.fulfill({ status: 503, json: { detail: "PRIVATE_TEST_SENTINEL" } });
    }
    return r.fulfill({ json: response });
  } });
  await start(page);
  for (let i = 1; i <= 3; i++) {
    await workspace(page).getByRole("alert").waitFor();
    assert.equal(Object.keys((await stored(page)).syllabi).length, 0);
    assert.doesNotMatch(await workspace(page).innerText(), /PRIVATE_TEST_SENTINEL/);
    assert.equal(calls.syllabus.length, i);
    await button(workspace(page), "Retry syllabus").click();
  }
  await ready(page);
  assert.equal(calls.syllabus.length, 4);
  assert.equal((await stored(page)).enrollments.length, 1);
});

test("local checkpoint grading, daily credit and calendar boundaries", async t => {
  const { page, calls } = await session(t);
  await page.clock.install({ time: new Date(2026, 0, 31, 23, 58) });
  await start(page);
  await ready(page);
  await complete(page, 0);
  const d = workspace(page);
  await button(d, "Mini checkpoint").click();
  assert.equal(await button(d, "Submit checkpoint").isDisabled(), true);
  assert.equal(await d.getByText(/SELECT specifies the output/).count(), 0);
  async function answer() {
    for (const [i, index] of [0, 1, 0].entries()) await d.locator(".quiz-question").nth(i).getByRole("radio").nth(index).check();
    await button(d, "Submit checkpoint").click();
    await d.getByText("Score 2 / 3").waitFor();
  }
  await answer();
  assert.match(await d.innerText(), /Incorrect/);
  assert.match(await d.innerText(), /COUNT\(\*\) counts every row/);
  await button(d, "Retry checkpoint").click();
  await answer();
  assert.equal((await stored(page)).activity.length, 2);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "learning-checkpoint");
  await page.clock.fastForward(180000);
  await button(d, "Retry checkpoint").click();
  await answer();
  await close(page);
  await nav(page, "Home");
  const tracker = page.getByRole("region", { name: "Learning consistency" });
  assert.match(await tracker.innerText(), /2 active days/);
  assert.match(await tracker.innerText(), /Current streak\s+2 days/);
  await page.reload();
  await button(page.getByRole("region", { name: "Resume learning" }), "Resume learning").click();
  await ready(page);
  await button(workspace(page), "Mini checkpoint").click();
  await workspace(page).getByText("Score 2 / 3").waitFor();
  assert.equal(calls.syllabus.length, 1);
  assert.equal(calls.analysis.length, 1);
});

test("claim reuses the current profile and manual retry preserves the course and claim", async t => {
  const { page, calls } = await session(t, { analysis: (r, c) => c.analysis.length === 2
    ? r.abort("failed") : r.fulfill({ json: c.analysis.length === 1 ? generated : notRequired }) });
  await page.getByLabel("Target role family").selectOption("DATA");
  await page.getByLabel("Target seniority").selectOption("Mid senior");
  await page.getByRole("textbox", { name: "Current skills" }).fill(" sql ");
  await page.getByRole("textbox", { name: "Current skills" }).press("Enter");
  await start(page);
  await ready(page);
  for (let i = 0; i < 10; i++) {
    assert.equal(await button(workspace(page), "Claim Skill & Re-Analyze").isDisabled(), true);
    await complete(page, i);
  }
  await workspace(page).getByText(/Add this self-reported skill/).waitFor();
  assert.match(await workspace(page).innerText(), /current Data · Mid senior profile/);
  await button(workspace(page), "Claim Skill & Re-Analyze").click();
  await page.getByRole("alert").waitFor();
  assert.equal(calls.analysis.length, 2);
  const payload = calls.analysis[1];
  assert.deepEqual(payload.current_skills.map(s => s.toLowerCase()), [...generated.student.current_skills.map(s => s.toLowerCase()), "sql"]);
  assert.equal(payload.target_role_family, "DATA");
  assert.equal(payload.target_seniority, "Mid senior");
  await button(page, "Retry analysis").click();
  await page.getByRole("heading", { name: "Explanation not required" }).waitFor();
  assert.deepEqual(calls.analysis[2], payload);
  await nav(page, "My Courses");
  await button(page, "Completed").click();
  await button(page, "Review course").click();
  await ready(page);
  assert.equal(await workspace(page).getByRole("progressbar").getAttribute("value"), "10");
  assert.match(await workspace(page).innerText(), /Self-reported skill claimed/);
  await workspace(page).getByRole("checkbox").first().uncheck();
  await page.waitForFunction(k => JSON.parse(localStorage.getItem(k)).enrollments[0].completed.length === 9, key);
  const record = await stored(page);
  assert.equal(record.enrollments[0].completed.length, 9);
  assert.equal(Object.keys(record.claims).length, 1);
  await close(page);
  await nav(page, "Skill Analyzer");
  assert.equal(await page.getByRole("button", { name: "Remove sql", exact: true }).count(), 1);
  assert.equal(calls.analysis.length, 3);
});

test("a new canonical skill enters the analysis once; a changed target uses a distinct cache", async t => {
  const { page, calls } = await session(t, { analysis: (r, c) => {
    const req = c.analysis.at(-1);
    return r.fulfill({ json: { ...generated, target_role: { family: req.target_role_family, seniority: req.target_seniority } } });
  } });
  await start(page); await ready(page);
  for (let i = 0; i < 10; i++) await complete(page, i);
  await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/v1/analyze")), button(workspace(page), "Claim Skill & Re-Analyze").click()]);
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  assert.deepEqual(calls.analysis[1].current_skills, [...generated.student.current_skills, "SQL"]);
  await page.getByLabel("Target role family").selectOption("DATA");
  await button(page, "Analyze skills").click();
  await start(page); await ready(page);
  assert.equal(await workspace(page).getByRole("progressbar").getAttribute("value"), "0");
  assert.equal(calls.syllabus.length, 2);
  assert.equal(Object.keys((await stored(page)).syllabi).length, 2);
  await close(page); await nav(page, "My Courses");
  assert.equal(await page.getByRole("heading", { name: "SQL", exact: true }).count(), 2);
});

for (const mode of ["quota", "blocked", "future version"]) {
  test(`learning remains usable in memory with ${mode} storage`, async t => {
    const { page, calls } = await session(t, { init: ({
      quota: () => { Storage.prototype.setItem = () => { throw new DOMException("Full", "QuotaExceededError"); }; },
      blocked: () => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } }),
      "future version": () => { localStorage.setItem("arizon.learning.v1", '{"version":99}'); localStorage.setItem("other.app", "keep"); },
    })[mode] });
    await start(page); await ready(page); await complete(page, 0);
    assert.match(await page.getByRole("main").innerText(), /session only/);
    await close(page); await nav(page, "My Courses"); await button(page, "Resume learning").click(); await ready(page);
    assert.equal(await workspace(page).getByRole("progressbar").getAttribute("value"), "1");
    assert.equal(calls.syllabus.length, 1);
    if (mode === "future version") assert.deepEqual(await page.evaluate(() => [localStorage.getItem("arizon.learning.v1"), localStorage.getItem("other.app")]), ['{"version":99}', "keep"]);
  });
}

test("workspace fits desktop, laptop, tablet and mobile, supports keyboard and restores its opener", async t => {
  const { page } = await session(t);
  const opener = button(page, "Start learning · SQL");
  await opener.click(); await ready(page);
  const d = workspace(page);
  await shot(page, "learning-workspace");
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 1024, height: 768 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(viewport);
    assert.ok(await d.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const box = await d.boundingBox();
    assert.ok(box.width <= viewport.width && box.x >= 0 && box.y >= 0);
    if (viewport.width === 390) await shot(page, "learning-mobile");
    if (viewport.width === 1366) await shot(page, "learning-laptop");
    if (viewport.width === 1024) await shot(page, "learning-tablet");
  }
  await button(d, "Course curriculum ▾").click();
  await d.getByRole("button", { name: /Filter a result set/ }).click();
  await d.getByRole("heading", { level: 1, name: "Filter a result set" }).waitFor();
  await d.getByRole("button", { name: "← Previous Topic" }).focus();
  await page.keyboard.press("Enter");
  assert.ok(await d.getByRole("heading", { level: 1 }).evaluate(el => document.activeElement === el));
  await page.keyboard.press("Escape");
  await d.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Resume learning · SQL");
});

test("corrupt cached curriculum recovers on explicit resume and keeps unrelated history", async t => {
  const { page, calls } = await session(t);
  await start(page); await ready(page); await complete(page, 0);
  await close(page); await nav(page, "My Courses");
  await page.evaluate(k => {
    const r = JSON.parse(localStorage.getItem(k));
    const id = r.enrollments[0].courseId;
    r.syllabi[id].checkpoint_quiz.pop();
    r.activity.push({ kind: "checkpoint_submitted", date: "2025-01-01" });
    r.enrollments.push({ courseId: "older-context", skill: "Other subject", status: "completed" });
    localStorage.setItem(k, JSON.stringify(r));
    localStorage.setItem("other.app", "keep");
  }, key);
  await page.reload();
  assert.equal(calls.syllabus.length, 1);
  await button(page, "Resume learning").click();
  await ready(page);
  assert.equal(calls.syllabus.length, 2);
  assert.equal(await workspace(page).getByRole("progressbar").getAttribute("value"), "0");
  const r = await stored(page);
  assert.equal(r.enrollments.length, 2);
  assert.ok(r.activity.some(a => a.date === "2025-01-01"));
  assert.equal(await page.evaluate(() => localStorage.getItem("other.app")), "keep");
});

test("a pending analysis and a pending syllabus can finish independently", async t => {
  const syllabus = Promise.withResolvers(), analysis = Promise.withResolvers();
  const { page, calls } = await session(t, {
    syllabus: (r, data) => { syllabus.resolve({ r, data }); },
    analysis: (r, c) => c.analysis.length === 1 ? r.fulfill({ json: generated }) : analysis.resolve(r),
  });
  await start(page); const pending = await syllabus.promise;
  await close(page);
  await button(page, "Analyze skills").click();
  const second = await analysis.promise;
  await page.getByRole("timer").waitFor();
  await nav(page, "My Courses"); await button(page, "Resume learning").click();
  await workspace(page).getByRole("timer").waitFor();
  await pending.r.fulfill({ json: syllabusFor(pending.data) }); await ready(page);
  await complete(page, 0); await close(page); await nav(page, "Skill Analyzer");
  await page.getByRole("timer").waitFor();
  await second.fulfill({ json: generated }); await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  assert.equal(calls.syllabus.length, 1);
  assert.equal(calls.analysis.length, 2);
});

test("simultaneous tabs share one generation and merge distinct topic credits", async t => {
  const pending = Promise.withResolvers();
  const { page, calls } = await session(t, { syllabus: (r, data) => pending.resolve({ r, data }) });
  await start(page); const { r, data } = await pending.promise;
  const other = await page.context().newPage();
  let duplicates = 0;
  await other.route("**/*", route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  await other.route("**/api/v1/learning/syllabus", route => { duplicates++; return route.fulfill({ json: syllabusFor(data) }); });
  await other.goto(origin + "#courses");
  await button(other, "Resume learning").click();
  await workspace(other).getByRole("timer").waitFor();
  await r.fulfill({ json: syllabusFor(data) });
  await Promise.all([ready(page), ready(other)]);
  await Promise.all([complete(page, 0), complete(other, 1)]);
  await page.waitForFunction(k => JSON.parse(localStorage.getItem(k)).enrollments[0].completed.length === 2, key);
  assert.equal((await stored(page)).activity.length, 2);
  assert.equal(calls.syllabus.length + duplicates, 1);
});

test("the current streak survives yesterday and breaks after a missed day", async t => {
  const { page } = await session(t);
  await page.clock.install({ time: new Date(2026, 1, 1, 10) });
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({
    version: 2, lessonVideos: {}, syllabi: {}, claims: {}, activity: [{ kind: "topic_completed", date: "2026-01-30" }, { kind: "checkpoint_submitted", date: "2026-01-31" }], enrollments: [],
  })), key);
  await page.reload();
  await nav(page, "Home");
  const tracker = page.getByRole("region", { name: "Learning consistency" });
  assert.match(await tracker.innerText(), /Current streak\s+2 days/);
  await page.clock.fastForward(86400000);
  await nav(page, "My Courses"); await nav(page, "Home");
  assert.match(await tracker.innerText(), /Current streak\s+0 days/);
  assert.match(await tracker.innerText(), /Longest streak\s+2 days/);
});

function customSyllabus(request) {
  const result = syllabusFor({ skill_name: request.subject });
  delete result.evidence;
  for (const topic of result.topics) delete topic.evidence_ids;
  return { ...result, course: { ...request, title: request.subject, origin: "custom" },
    grounding: { type: "ai_generated", market_evidence_available: false } };
}

test("custom generation, manual retry, preview, enrollment, learning and review use one cache", async t => {
  const { page, calls } = await session(t);
  await nav(page, "Course Generator");
  const pending = Promise.withResolvers();
  const customCalls = [];
  await page.route("**/learning/custom-syllabus", route => {
    const body = route.request().postDataJSON();
    customCalls.push(body);
    if (customCalls.length === 1) return pending.resolve(route);
    return route.fulfill({ json: customSyllabus(body) });
  });
  await page.getByLabel("What do you want to learn?").fill("SQL");
  await page.getByLabel("Learning level").selectOption("advanced");
  await page.getByLabel("Learning goal").fill("Check an analysis");
  await page.locator(".generator-form").evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  const first = await pending.promise;
  await page.getByRole("timer").waitFor();
  assert.equal(customCalls.length, 1);
  assert.ok(await button(page, "Generating course…").isDisabled());
  await first.fulfill({ status: 503, json: {} });
  await page.getByRole("alert").waitFor();
  await button(page,"Retry generation").click();
  await button(page,"Start Learning").waitFor();
  assert.deepEqual(customCalls[1], { subject:"SQL", learning_level:"advanced", learning_goal:"Check an analysis" });
  assert.equal((await stored(page)).enrollments.length,0);
  await shot(page,"course-generator");
  await button(page,"Generate my course").click();
  assert.equal(customCalls.length,2);
  await button(page,"Start Learning").click(); await ready(page);
  const d = workspace(page);
  assert.match(await d.innerText(), /Self-directed course/);
  assert.doesNotMatch(await d.innerText(), /postings|% demand|Claim Skill/i);
  await shot(page,"custom-workspace");
  await complete(page,0);
  await button(d,"Mini checkpoint").click();
  for (const [i,j] of [0,1,2].entries()) await d.locator("fieldset").nth(i).getByRole("radio").nth(j).check();
  await button(d,"Submit checkpoint").click();
  await d.getByText("Score 3 / 3").waitFor();
  await nav(page,"Home");
  const resume = page.getByRole("region",{name:"Resume learning"});
  assert.match(await resume.innerText(),/Next: Select columns with intent/);
  assert.equal(await resume.getByRole("progressbar", { name: "Course progress" }).getAttribute("aria-valuenow"), "1");
  assert.equal(await resume.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(27, 45, 69)");
  await button(resume,"Resume learning").click();
  for (let i=1; i<10; i++) await complete(page,i);
  await button(d,"Complete Course").click(); await page.getByRole("heading",{name:"My Courses",exact:true}).waitFor();
  await button(page,"Custom courses").click();
  await button(page,"Review course").click(); await ready(page);
  assert.ok(await button(d,"Review Course").isEnabled());
  await page.reload(); await ready(page);
  assert.equal(await d.getByRole("progressbar").getAttribute("value"),"10");
  await nav(page,"Skill Analyzer");
  assert.equal(await button(page,"Remove SQL").count(),0);
  assert.equal(calls.analysis.length,1);
  await button(page,"Analyze skills").click();
  await start(page); await ready(page);
  const record = await stored(page);
  assert.equal(Object.keys(record.claims).length,0);
  assert.equal(record.activity.length,11);
  assert.deepEqual(Object.keys(record.syllabi).map(k => JSON.parse(k)[0]).sort(),["custom","roadmap"]);
  assert.equal(customCalls.length,2); assert.equal(calls.analysis.length,2);
  await nav(page,"My Courses"); await shot(page,"unified-library");
});

test("all destinations, deep-link recovery and browser history work without extra requests", async t => {
  const { page, calls } = await session(t);
  assert.deepEqual(await page.getByRole("navigation").getByRole("link").evaluateAll(links => links.map(a => a.getAttribute("aria-label"))),
    ["Home","Skill Analyzer","Course Generator","AI Tutor","My Courses","Role Roadmaps","Practice Arena Coming Soon","Assessments Coming Soon"]);
  await nav(page,"AI Tutor");
  assert.match(await page.getByRole("main").innerText(),/Qwen 2.5 7B · Local Ollama/);
  const tutor = page.getByRole("region", { name: "Arizon AI Tutor" });
  assert.equal(await tutor.getByRole("textbox", { name: "Your question" }).count(), 1);
  assert.equal(await button(tutor, "Send").isDisabled(), true);
  assert.match(await tutor.innerText(), /Availability unchecked/);
  await nav(page,"Skill Analyzer");
  await start(page); await ready(page);
  const d = workspace(page);
  await button(d,"Next Topic →").click();
  await d.getByRole("heading",{level:1,name:"Select columns with intent"}).waitFor();
  const second = page.url();
  await page.reload(); await ready(page);
  assert.equal(page.url(),second);
  await page.goBack(); await d.getByRole("heading",{level:1,name:"Read a relational table"}).waitFor();
  await page.waitForFunction(k => JSON.parse(localStorage[k]).enrollments[0].lastTopic === "topic-01",key);
  await page.goForward(); await d.getByRole("heading",{level:1,name:"Select columns with intent"}).waitFor();
  await page.goto(second.replace(/topic-02$/,"invalid"));
  await page.waitForURL(second);
  await page.goto(origin+"#/learn/%QQ");
  await page.getByRole("heading",{name:"Course unavailable"}).waitFor();
  await page.getByRole("link",{name:"Return to My Courses"}).click();
  await page.getByRole("heading",{name:"My Courses",exact:true}).waitFor();
  assert.equal(calls.syllabus.length,1); assert.equal(calls.analysis.length,1);
});

test("learner-controlled videos validate, persist, handle player errors and recover without changing progress", async t => {
  const { page, calls } = await session(t);
  let scripts = 0, searches = 0;
  const id = "Ab_cd-12345", next = "anotherID01";
  await page.route("https://www.youtube.com/iframe_api", route => {
    scripts++;
    return route.fulfill({contentType:"text/javascript",body:`window.YT={Player:class {
      constructor(frame,options){this.frame=frame; window.failPlayer=options.events.onError; options.events.onReady()}
      destroy(){this.frame.remove()}
    }};window.onYouTubeIframeAPIReady();`});
  });
  await page.route("https://www.youtube.com/embed/**", route => route.fulfill({ contentType:"text/html",body:"<title>Mock player</title>" }));
  await page.route("**/learning/videos?*", route => {
    searches++;
    return searches === 1 ? route.fulfill({status:503,json:{}}) : route.fulfill({json:[{video_id:id,title:"Mock lesson",channel:"Test channel"}]});
  });
  await start(page); await ready(page);
  const d = workspace(page), input = d.getByLabel("Paste YouTube URL");
  assert.equal(await d.locator("iframe").count(),0);
  assert.equal(scripts,0); assert.equal(searches,0);
  for (const url of ["https://youtube.com.example.org/watch?v="+id, "https://evil.org/watch?v="+id,
    "https://youtu.be/wrong", "javascript:void(0)", "https://evil@youtube.com/watch?v="+id,
    "https://www.youtube.com/playlist?list="+id]) {
    await input.fill(url); await button(d,"Load video").click(); await d.getByRole("alert").waitFor();
    assert.equal(await d.locator("iframe").count(),0);
  }
  await button(d,"Discover videos").click();
  await d.getByText(/Discovery is unavailable/).waitFor();
  await complete(page,0);
  for (const [i,url] of ["https://youtu.be/"+id,"https://www.youtube.com/shorts/"+next,
    "https://www.youtube.com/watch?v="+id,"https://www.youtube.com/embed/"+next].entries()) {
    await input.fill(url); await button(d,i === 0 ? "Load video" : "Change video").click();
    await d.locator('iframe[src*="/embed/'+(i%2 ? next : id)+'?"]').waitFor();
  }
  const frameUrl = new URL(await d.locator("iframe").getAttribute("src"));
  assert.equal(frameUrl.origin,"https://www.youtube.com");
  assert.equal(frameUrl.searchParams.get("origin"),new URL(origin).origin);
  assert.equal(scripts,1);
  await page.evaluate(() => window.failPlayer());
  await d.getByText("This video could not be played here.").waitFor();
  assert.equal(await d.getByRole("link",{name:/Watch on YouTube/}).getAttribute("href"),"https://www.youtube.com/watch?v="+next);
  await button(d,"Retry player").click(); await d.locator("iframe").waitFor();
  await button(d,"Next Topic →").click(); await d.getByText("No video selected").waitFor();
  await page.goBack(); await d.locator("iframe").waitFor();
  await page.reload(); await d.locator("iframe").waitFor();
  assert.equal(await d.getByRole("checkbox").isChecked(),true);
  await button(d,"Discover videos").click(); await button(d,"Mock lesson · Test channel").click();
  await d.locator('iframe[src*="/embed/'+id+'?"]').waitFor();
  assert.equal(Object.values((await stored(page)).lessonVideos)[0].source,"youtube_api");
  await button(d,"Remove video").click(); await d.getByText("No video selected").waitFor();
  assert.equal(Object.keys((await stored(page)).lessonVideos).length,0);
  assert.equal((await stored(page)).activity.length,1);
  assert.equal(calls.syllabus.length,1);
});

test("migration retains the real v1 schema, history and credit identities; valid v2 wins on reload", async t => {
  const { page, calls } = await session(t);
  const syllabus = syllabusFor({ skill_name:"SQL",target_role_family:"AI_ML",target_seniority:"Associate" });
  const oldKey = JSON.stringify([1,"sql","AI_ML","Associate"]);
  const date = "2026-01-20", stamp=date+"T11:35:00.000Z", first=syllabus.topics[0].id;
  const v1 = JSON.stringify({ version:1, syllabi:{[oldKey]:syllabus}, claims:{[oldKey]:{course:syllabus.course,claimedAt:stamp}},
    enrollments:[{courseId:oldKey,course:syllabus.course,enrolledAt:stamp,lastStudiedAt:stamp,lastTopic:syllabus.topics[2].id,
      completed:[first],checkpoint:{answers:[0,1,2],score:3,submittedAt:stamp}}],
    activity:[{kind:"topic_completed",date,credit:JSON.stringify([oldKey,"topic_completed", first])}] });
  await page.evaluate(([raw,k]) => {
    localStorage.setItem("arizon.learning.v1",raw); localStorage.setItem(k,"interrupted");
  },[v1,key]);
  await page.goto(origin+"#courses"); await page.reload();
  await button(page,"Resume learning").click(); await ready(page);
  const d=workspace(page);
  await d.getByRole("heading",{name:"Filter a result set",level:1}).waitFor();
  let r=await stored(page);
  assert.equal(r.version,2); assert.equal(r.enrollments[0].enrolledAt,stamp);
  assert.deepEqual(r.enrollments[0].completed,[first]);
  assert.deepEqual(r.enrollments[0].checkpoint,{answers:[0,1,2],score:3,submittedAt:stamp});
  assert.equal(Object.values(r.claims)[0].claimedAt,stamp);
  assert.deepEqual(Object.values(r.syllabi)[0].topics,syllabus.topics);
  assert.equal(r.activity.length,1); assert.equal(r.activity[0].date,date);
  await d.locator(".study-topics button").first().click();
  await d.getByRole("checkbox").uncheck();
  await page.waitForFunction(k => JSON.parse(localStorage[k]).enrollments[0].completed.length === 0,key);
  await complete(page,0); await complete(page,1);
  await page.waitForFunction(k => JSON.parse(localStorage[k]).enrollments[0].completed.length === 2,key);
  await page.reload(); await ready(page);
  r=await stored(page);
  assert.equal(r.enrollments[0].completed.length,2);
  assert.equal(r.activity.length,2);
  assert.equal(await page.evaluate(() => localStorage.getItem("arizon.learning.v1")),v1);
  assert.equal(calls.syllabus.length,0);
});

test("reload resumes interrupted roadmap generation and keeps enrollment explicit", async t => {
  const first = Promise.withResolvers();
  const { page, calls } = await session(t,{syllabus:(r,data,c) => {
    if (c.syllabus.length === 1) return first.resolve();
    return r.fulfill({json:syllabusFor(data)});
  }});
  await start(page); await first.promise;
  await page.reload(); await ready(page);
  assert.equal((await stored(page)).enrollments.length,1);
  assert.equal(calls.syllabus.length,2);
});

test("a failed migration write keeps the recovered v1 curriculum usable for the session", async t => {
  const { page, calls } = await session(t);
  const syllabus=syllabusFor({skill_name:"SQL",target_role_family:"AI_ML",target_seniority:"Associate"});
  const oldKey=JSON.stringify([1,"sql","AI_ML","Associate"]);
  const raw=JSON.stringify({version:1,syllabi:{[oldKey]:syllabus},claims:{},activity:[],
    enrollments:[{courseId:oldKey,course:syllabus.course,enrolledAt:"2026-01-01T12:00:00Z",
      lastTopic:syllabus.topics[1].id,completed:[syllabus.topics[0].id],checkpoint:null}]});
  await page.addInitScript(([raw,k]) => {
    localStorage.setItem("arizon.learning.v1",raw);
    localStorage.removeItem(k);
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(name,value) {
      if (name === k) throw new DOMException("Full","QuotaExceededError");
      return write.call(this,name,value);
    };
  },[raw,key]);
  await page.goto(origin+"#courses"); await page.reload();
  await button(page,"Resume learning").click(); await ready(page);
  assert.match(await page.getByRole("main").innerText(),/session only/);
  assert.equal(await workspace(page).getByRole("progressbar").getAttribute("value"),"1");
  await complete(page,1);
  await workspace(page).getByText("2 of 10 topics complete").waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("arizon.learning.v1")),raw);
  assert.equal(calls.syllabus.length,0);
});

test("unknown future storage is preserved when a readable v1 snapshot also exists", async t => {
  const future='{"version":3,"payload":"preserve"}';
  const {page}=await session(t,{init:() => {
    localStorage.setItem("arizon.learning.v2",'{"version":3,"payload":"preserve"}');
    localStorage.setItem("arizon.learning.v1",'{"version":1,"activity":[],"enrollments":[]}');
  }});
  await start(page); await ready(page); await complete(page,0);
  assert.match(await page.getByRole("main").innerText(),/session only/);
  assert.equal(await page.evaluate(k => localStorage.getItem(k),key),future);
});

test("custom level and goal distinguish cached previews and a failure preserves earlier work", async t => {
  const {page}=await session(t);
  await nav(page,"Course Generator");
  let calls=0;
  await page.route("**/learning/custom-syllabus",r => {
    calls++;
    const body=r.request().postDataJSON();
    if (body.subject === "Unavailable") return r.fulfill({status:502,json:{}});
    return r.fulfill({json:customSyllabus(body)});
  });
  const subject=page.getByLabel("What do you want to learn?");
  const level=page.getByLabel("Learning level"), goal=page.getByLabel("Learning goal");
  await subject.fill("SQL");
  const previews=page.locator(".generated-courses article");
  for (const [i,[setting,intent]] of [["beginner",""],["advanced",""],["advanced","Tune joins"]].entries()) {
    await level.selectOption(setting); await goal.fill(intent);
    await button(page,"Generate my course").click(); await previews.nth(i).waitFor();
  }
  await goal.fill("  tune   joins  "); await button(page,"Generate my course").click();
  await subject.fill("Unavailable"); await button(page,"Generate my course").click();
  await page.getByRole("alert").waitFor();
  assert.equal(calls,4); assert.equal(await previews.count(),3);
  const r=await stored(page);
  assert.equal(r.enrollments.length,0); assert.equal(Object.keys(r.syllabi).length,3);
  assert.equal(r.activity.length,0);
});
