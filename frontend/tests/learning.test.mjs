import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright";
import { generated, notRequired } from "./fixtures/analysis.mjs";
import { syllabusFor } from "./fixtures/syllabus.mjs";

let server, browser, origin;
const key = "arizon.learning.v1";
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
  await page.goto(origin);
  await page.getByRole("button", { name: "Analyze skills" }).click();
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  assert.equal(calls.syllabus.length, 0);
  return { page, calls };
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const drawer = p => p.getByRole("dialog");
const start = (p, skill = "SQL") => button(p, "Start learning · " + skill).click();
const nav = (p, name) => p.getByRole("navigation").getByRole("link", { name, exact: true }).click();
const ready = p => drawer(p).getByRole("heading", { name: "Course curriculum" }).waitFor();
const stored = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
async function close(p) {
  await button(drawer(p), "Close curriculum").click();
  await drawer(p).waitFor({ state: "detached" });
}
async function complete(p, index) {
  const topic = drawer(p).locator(".study-topics > li").nth(index);
  const toggle = topic.getByRole("button");
  if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
  await topic.getByRole("checkbox").check();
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
  const d = drawer(page);
  const topic = d.locator(".study-topics li").first();
  assert.equal(await d.getByRole("button", { expanded: true }).count(), 1);
  assert.match(await topic.innerText(), /Identify the columns and rows/);
  assert.match(await topic.innerText(), /Quick cheat sheet/);
  const video = topic.getByRole("link");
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
  const hero = page.getByRole("region", { name: "Resume learning" });
  assert.match(await hero.innerText(), /2 of 10 topics complete/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "learning-home");
  await button(hero, "Resume learning").click();
  await ready(page);
  assert.equal(await d.getByRole("button", { name: /Filter a result set/ }).getAttribute("aria-expanded"), "true");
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
  await drawer(page).getByRole("timer").waitFor();
  await close(page);
  await button(page, "Resume learning · SQL").click();
  await drawer(page).getByRole("timer").waitFor();
  await close(page);
  const second = generated.roadmap.items[1].skill;
  await start(page, second);
  await drawer(page).getByRole("timer").waitFor();
  assert.equal(calls.syllabus.length, 2);
  await pending.get("SQL").fulfill({ json: syllabusFor(calls.syllabus[0]) });
  await page.waitForFunction(k => Object.keys(JSON.parse(localStorage.getItem(k)).syllabi).length === 1, key);
  assert.match(await drawer(page).innerText(), /Generating your syllabus/);
  const different = syllabusFor(calls.syllabus[1]);
  different.topics[0].title = "Build a pipeline";
  await pending.get(second).fulfill({ json: different });
  await ready(page);
  assert.equal(await drawer(page).getByRole("button", { name: /Build a pipeline/ }).count(), 1);
  await close(page);
  await button(page, "Resume learning · SQL").click();
  await ready(page);
  assert.equal(await drawer(page).getByRole("button", { name: /Build a pipeline/ }).count(), 0);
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
    await drawer(page).getByRole("alert").waitFor();
    assert.equal(Object.keys((await stored(page)).syllabi).length, 0);
    assert.doesNotMatch(await drawer(page).innerText(), /PRIVATE_TEST_SENTINEL/);
    assert.equal(calls.syllabus.length, i);
    await button(drawer(page), "Retry syllabus").click();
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
  const d = drawer(page);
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
  await d.locator(".study-scroll").evaluate(el => { el.scrollTop = 0; });
  await shot(page, "learning-checkpoint");
  await page.clock.fastForward(180000);
  await button(d, "Retry checkpoint").click();
  await answer();
  await close(page);
  const tracker = page.getByRole("region", { name: "Learning consistency" });
  assert.match(await tracker.innerText(), /2 active days/);
  assert.match(await tracker.innerText(), /Current streak\s+2 days/);
  await page.reload();
  await button(page.getByRole("region", { name: "Resume learning" }), "Resume learning").click();
  await ready(page);
  await button(drawer(page), "Mini checkpoint").click();
  await drawer(page).getByText("Score 2 / 3").waitFor();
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
    assert.equal(await button(drawer(page), "Claim Skill & Re-Analyze").isDisabled(), true);
    await complete(page, i);
  }
  await drawer(page).getByText(/Add this self-reported skill/).waitFor();
  assert.match(await drawer(page).innerText(), /current Data · Mid senior profile/);
  await button(drawer(page), "Claim Skill & Re-Analyze").click();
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
  assert.equal(await drawer(page).getByRole("progressbar").getAttribute("value"), "10");
  assert.match(await drawer(page).innerText(), /Self-reported skill claimed/);
  await drawer(page).getByRole("checkbox").first().uncheck();
  await page.waitForFunction(k => JSON.parse(localStorage.getItem(k)).enrollments[0].completed.length === 9, key);
  const record = await stored(page);
  assert.equal(record.enrollments[0].completed.length, 9);
  assert.equal(Object.keys(record.claims).length, 1);
  await close(page);
  await nav(page, "Home");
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
  await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/v1/analyze")), button(drawer(page), "Claim Skill & Re-Analyze").click()]);
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  assert.deepEqual(calls.analysis[1].current_skills, [...generated.student.current_skills, "SQL"]);
  await page.getByLabel("Target role family").selectOption("DATA");
  await button(page, "Analyze skills").click();
  await start(page); await ready(page);
  assert.equal(await drawer(page).getByRole("progressbar").getAttribute("value"), "0");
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
    assert.match(await drawer(page).innerText(), /session only/);
    await close(page); await nav(page, "My Courses"); await button(page, "Resume learning").click(); await ready(page);
    assert.equal(await drawer(page).getByRole("progressbar").getAttribute("value"), "1");
    assert.equal(calls.syllabus.length, 1);
    if (mode === "future version") assert.deepEqual(await page.evaluate(() => [localStorage.getItem("arizon.learning.v1"), localStorage.getItem("other.app")]), ['{"version":99}', "keep"]);
  });
}

test("drawer fits desktop, tablet and mobile, traps focus and returns to its opener", async t => {
  const { page } = await session(t);
  const opener = button(page, "Start learning · SQL");
  await opener.click(); await ready(page);
  const d = drawer(page);
  await shot(page, "learning-drawer");
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(viewport);
    assert.ok(await d.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const box = await d.boundingBox();
    assert.ok(box.width <= viewport.width && box.x >= 0 && box.y >= 0);
    if (viewport.width === 390) await shot(page, "learning-mobile");
  }
  await button(d, "Close curriculum").focus();
  await page.keyboard.press("Shift+Tab");
  assert.ok(await d.evaluate(el => el.contains(document.activeElement)));
  await page.locator("#skill-entry").evaluate(el => el.focus());
  assert.ok(await d.evaluate(el => el.contains(document.activeElement)));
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
  assert.equal(await drawer(page).getByRole("progressbar").getAttribute("value"), "0");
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
  await drawer(page).getByRole("timer").waitFor();
  await pending.r.fulfill({ json: syllabusFor(pending.data) }); await ready(page);
  await complete(page, 0); await close(page); await nav(page, "Home");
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
  await drawer(other).getByRole("timer").waitFor();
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
    version: 1, activity: [{ kind: "topic_completed", date: "2026-01-30" }, { kind: "checkpoint_submitted", date: "2026-01-31" }], enrollments: [],
  })), key);
  await page.reload();
  const tracker = page.getByRole("region", { name: "Learning consistency" });
  assert.match(await tracker.innerText(), /Current streak\s+2 days/);
  await page.clock.fastForward(86400000);
  await nav(page, "My Courses"); await nav(page, "Home");
  assert.match(await tracker.innerText(), /Current streak\s+0 days/);
  assert.match(await tracker.innerText(), /Longest streak\s+2 days/);
});
