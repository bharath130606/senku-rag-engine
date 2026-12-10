import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { syllabusFor } from "./fixtures/syllabus.mjs";

const storageKey = "arizon.learning.v2";
const model = "qwen2.5:7b";
const backend = "http://127.0.0.1:8000";
const capture = process.env.ARIZON_TUTOR_SCREENSHOTS;
const roadmapId = JSON.stringify(["roadmap", "sql", "AI_ML", "Associate", 1]);
const customId = JSON.stringify(["custom", "sql", "beginner", "build a personal budget", 1]);
const quickPrompts = [
  "Define this topic in one sentence.",
  "Explain this topic in one short paragraph.",
  "Give one brief practical example in 3–4 lines.",
  "List 3 common mistakes in one short line each.",
];
const sample = [
  "A decorator wraps a function to add behavior while keeping its original call interface.", "",
  "1. Accept the original function as an argument.", "2. Return a function that calls it.", "",
  "- Use `@trace` above the function definition.", "",
  "```python", "@trace", "def greet(name):", "    return f'Hello, {name}!'", "```",
].join("\n");

let server, browser, origin;
before(async () => {
  server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
  await server.listen();
  origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({ executablePath: process.env.SENKU_TEST_CHROMIUM });
});
after(async () => { await browser?.close(); await server?.close(); });

function savedCourses() {
  const syllabus = syllabusFor({ skill_name: "SQL", target_role_family: "AI_ML", target_seniority: "Associate" });
  syllabus.course.origin = "roadmap";
  syllabus.topics[1].takeaways = ["Select only the columns you need.", "Name computed columns clearly."];
  const custom = structuredClone(syllabus);
  custom.course = { origin: "custom", title: "SQL for home budgeting", subject: "SQL", learning_level: "beginner",
    learning_goal: "Build a personal budget" };
  custom.grounding = { type: "ai_generated", market_evidence_available: false };
  delete custom.evidence;
  for (const topic of custom.topics) delete topic.evidence_ids;
  custom.topics[0] = { ...custom.topics[0], title: "Read a budget table", learning_objective: "Find recurring expenses in a budget.",
    takeaways: ["Separate fixed and variable expenses.", "Check that each row represents one payment."] };
  const enrolledAt = "2026-01-05T12:00:00.000Z";
  return {
    version: 2, syllabi: { [roadmapId]: syllabus, [customId]: custom }, claims: {},
    enrollments: [[roadmapId, syllabus], [customId, custom]].map(([courseId, s]) => ({
      course: s.course, courseId, enrolledAt, lastStudiedAt: enrolledAt, completed: [], lastTopic: "topic-01", checkpoint: null,
    })),
    activity: [],
    lessonVideos: { [JSON.stringify([roadmapId, "topic-02"])]: {
      videoId: "Ab_cd-12345", source: "manual", selectedAt: enrolledAt,
    } },
  };
}

function availability(status = "ready", extra = {}) {
  return { status, provider: "ollama", model, local_only: true,
    model_installed: status === "ready" || status === "busy", busy: status === "busy", ...extra };
}
function answer(text = sample) {
  return { status: "success", provider: "ollama", model, answer: text, duration_ms: 125.5,
    request_id: "mock-correlation-id", finish_reason: "stop", truncated: false };
}
function defer() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function session(t, { viewport = { width: 1440, height: 900 }, chat, status, initial = "#home", ignoreAbort } = {}) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce" });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const calls = { chat: [], status: 0, other: [] };
  await page.addInitScript(({ record, key, ignoreAbort }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(record));
    if (localStorage.getItem("arizon.learning.v1") === null) localStorage.setItem("arizon.learning.v1", '{"version":1}');
    window.tutorAborts = [];
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (url, options) => {
      if (String(url).includes("/api/v1/tutor/")) {
        options?.signal?.addEventListener("abort", () => window.tutorAborts.push(String(url)), { once: true });
        if (ignoreAbort) return nativeFetch(url, { ...options, signal: undefined });
      }
      return nativeFetch(url, options);
    };
  }, { record: savedCourses(), key: storageKey, ignoreAbort });
  await page.route("**/*", route => {
    const url = route.request().url();
    if (url.startsWith(origin)) return route.continue();
    if (!url.startsWith("https://www.youtube.com/")) calls.other.push(url);
    return route.abort();
  });
  await page.route("**/api/v1/tutor/status", route => {
    calls.status++;
    assert.equal(route.request().url(), backend + "/api/v1/tutor/status");
    assert.equal(route.request().method(), "GET");
    return status ? status(route, calls.status) : route.fulfill({ json: availability() });
  });
  await page.route("**/api/v1/tutor/chat", route => {
    assert.equal(route.request().url(), backend + "/api/v1/tutor/chat");
    assert.equal(route.request().method(), "POST");
    const payload = route.request().postDataJSON();
    calls.chat.push(payload);
    return chat ? chat(route, payload, calls.chat.length) : route.fulfill({ json: answer() });
  });
  await page.goto(origin + initial);
  return { page, calls };
}

const panel = page => page.getByRole("region", { name: "Arizon AI Tutor" });
const button = (surface, name) => surface.getByRole("button", { name, exact: true });
const input = surface => surface.getByRole("textbox", { name: "Your question" });
const promptGroup = surface => surface.getByRole("group", { name: "Topic quick prompts" });
const coursePath = (id, n = "01") => "#/learn/" + encodeURIComponent(id) + "/topic-" + n;
const navigate = (page, hash) => page.evaluate(value => { location.hash = value; }, hash);
async function submit(surface, question) {
  await input(surface).fill(question);
  await button(surface, "Send").click();
}
async function screenshot(surface, name) {
  if (!capture) return;
  await mkdir(capture, { recursive: true });
  const page = typeof surface.page === "function" ? surface.page() : surface;
  const notice = await panel(page).evaluateHandle(node => {
    const label = document.createElement("p");
    label.textContent = "Browser test · Mocked tutor responses";
    Object.assign(label.style, { fontSize: ".75rem", color: "var(--muted)" });
    node.prepend(label);
    return label;
  });
  try {
    await surface.screenshot({ path: join(capture, name + ".png"), animations: "disabled" });
  } finally {
    await notice.evaluate(node => node.remove());
    await notice.dispose();
  }
}
const noCalls = { chat: [], status: 0, other: [] };

test("standalone keyboard chat renders safe formatting, follows up, clears, and resets on reload", async t => {
  const { page, calls } = await session(t, { chat: (route, _, n) => route.fulfill({ json: answer(n === 2
    ? "<img src=x onerror=alert(1)> [unsafe](javascript:alert(1))" : sample) }) });
  const tutor = panel(page);
  assert.deepEqual(calls, noCalls);
  await page.getByRole("link", { name: "AI Tutor", exact: true }).click();
  await tutor.getByText("Understand more. Think further.").waitFor();
  assert.equal(await promptGroup(tutor).count(), 0);
  assert.equal(await tutor.getByText("Availability unchecked").count(), 1);
  await button(tutor, "Refresh status").click();
  await tutor.getByText("Model installed · Ready").waitFor();
  await screenshot(page, "standalone-empty");
  const question = "Explain Python decorators in three short sentences.";
  await input(tutor).fill(question);
  await input(tutor).press("Shift+Enter");
  assert.equal(calls.chat.length, 0);
  await input(tutor).press("Enter");
  await tutor.locator("pre code").waitFor();
  assert.deepEqual(calls.chat[0], { mode: "general", question, history: [] });
  assert.match(await tutor.locator("pre code").innerText(), /def greet/);
  assert.equal(await tutor.locator(".tutor-answer ol li").count(), 2);
  assert.equal(await tutor.locator(".tutor-answer ul li code").innerText(), "@trace");
  assert.match(await tutor.locator(".tutor-answer-actions").innerText(), /\d+\.\d+s elapsed/);
  await screenshot(page, "standalone-mocked-conversation");
  await submit(tutor, "How does wrapping preserve the interface?");
  await tutor.getByText(/<img src=x/).waitFor();
  assert.equal(await tutor.locator(".tutor-answer img, .tutor-answer a").count(), 0);
  assert.deepEqual(calls.chat[1].history, [{ role: "user", content: question }, { role: "assistant", content: sample }]);
  await button(tutor, "Clear conversation").click();
  await tutor.getByText("Understand more. Think further.").waitFor();
  await submit(tutor, "Start a fresh conversation.");
  await tutor.locator("pre code").waitFor();
  assert.deepEqual(calls.chat[2].history, []);
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes("fresh conversation")), false);
  await page.reload();
  await tutor.getByText("Understand more. Think further.").waitFor();
  assert.equal(await tutor.locator(".tutor-turn").count(), 0);
  assert.deepEqual(calls.other, []);
});

test("manual status refresh displays all states including a digest discrepancy", async t => {
  const responses = ["offline", "model_missing", "busy", "unavailable", "ready", "unavailable"];
  const { page, calls } = await session(t, { initial: "#tutor", status: (route, n) => route.fulfill({
    json: availability(responses[n - 1], n === 6 ? { model_digest_mismatch: true, model_installed: true } : {}),
  }) });
  const tutor = panel(page);
  for (const label of ["Ollama offline", "Model missing", "Tutor busy", "Status unavailable",
    "Model installed · Ready", "Model identity differs"]) {
    await button(tutor, "Refresh status").click();
    await tutor.getByText(label, { exact: true }).waitFor();
    if (label === "Ollama offline") await screenshot(page, "standalone-ollama-offline");
  }
  assert.equal(calls.status, 6);
  assert.equal(calls.chat.length, 0);
});

test("cached roadmap and custom topics supply actual context and restore isolated conversations", async t => {
  const record = savedCourses();
  const { page, calls } = await session(t, { initial: coursePath(roadmapId),
    chat: (route, data) => route.fulfill({ json: answer("Mock response for " + (data.context?.topic_title ?? "general study")) }) });
  const tutor = panel(page);
  await tutor.getByText(/Read a relational table/).waitFor();
  assert.deepEqual(calls, noCalls);
  assert.deepEqual(await promptGroup(tutor).getByRole("button").allTextContents(), quickPrompts);
  const before = await page.evaluate(key => localStorage.getItem(key), storageKey);
  for (const [id, index, prompt] of [
    [roadmapId, 0, quickPrompts[0]], [roadmapId, 1, quickPrompts[2]],
    [customId, 0, quickPrompts[3]],
  ]) {
    const syllabus = record.syllabi[id];
    const topic = syllabus.topics[index];
    if (id === customId) await navigate(page, coursePath(id));
    else if (index === 1) await button(page, "Next Topic →").click();
    await tutor.getByText(new RegExp(topic.title)).waitFor();
    assert.equal(await tutor.locator(".tutor-turn").count(), 0);
    const count = calls.chat.length;
    await input(tutor).fill("Previous draft");
    await button(tutor, prompt).click();
    assert.equal(await input(tutor).inputValue(), prompt);
    assert.equal(await input(tutor).evaluate(node => node === document.activeElement), true);
    assert.equal(await tutor.locator(".tutor-turn").count(), 0);
    assert.equal(calls.chat.length, count);
    const question = id === customId ? "List 2 budgeting mistakes in one short line each." : prompt;
    if (question !== prompt) {
      await input(tutor).fill(question);
      await input(tutor).press("Enter");
    } else {
      await button(tutor, "Send").click();
    }
    await tutor.getByText("Mock response for " + topic.title, { exact: true }).waitFor();
    assert.equal(calls.chat.length, count + 1);
    assert.deepEqual(calls.chat[count], {
      mode: "course", question, history: [],
      context: { course_id: id, course_origin: syllabus.course.origin, course_title: syllabus.course.title ?? "SQL",
        topic_id: topic.id, topic_title: topic.title, learning_objective: topic.learning_objective, takeaways: topic.takeaways },
    });
    if (id === roadmapId && index === 0) {
      assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), before);
      await screenshot(tutor, "embedded-roadmap-mocked");
    }
    if (id === customId) await screenshot(tutor, "embedded-custom-mocked");
  }
  await navigate(page, coursePath(roadmapId));
  await tutor.getByText("Mock response for Read a relational table", { exact: true }).waitFor();
  await button(tutor, "Clear conversation").click();
  await button(page, "Next Topic →").click();
  await tutor.getByText("Mock response for Select columns with intent", { exact: true }).waitFor();
  await navigate(page, "#tutor");
  await tutor.getByText("Understand more. Think further.").waitFor();
  await submit(tutor, "General study");
  await tutor.getByText("Mock response for general study").waitFor();
  assert.deepEqual(calls.chat[3], { mode: "general", question: "General study", history: [] });
  await navigate(page, coursePath(customId));
  await tutor.getByText("Mock response for Read a budget table", { exact: true }).waitFor();
  assert.equal(calls.status, 0);
  assert.equal(calls.chat.length, 4);
  assert.deepEqual(calls.other, []);
  const actual = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
  assert.deepEqual(actual.activity, []);
  assert.deepEqual(actual.enrollments.map(e => e.completed), [[], []]);
  assert.deepEqual(actual.lessonVideos, record.lessonVideos);
  assert.equal(await page.evaluate(() => localStorage.getItem("arizon.learning.v1")), '{"version":1}');
});

test("real elapsed time, duplicate prevention, Stop waiting, busy refresh, and manual retry", async t => {
  const first = defer();
  const { page, calls } = await session(t, { initial: "#tutor", ignoreAbort: true,
    status: (route, n) => route.fulfill({ json: availability(n === 1 ? "busy" : "ready") }),
    chat: async (route, _, n) => {
      if (n === 1) await first.promise;
      return route.fulfill({ json: answer(n === 1 ? "Late answer to discard" : "Retried answer") });
    } });
  t.after(() => first.resolve());
  const tutor = panel(page);
  await page.clock.install();
  await submit(tutor, "Explain abstraction with an example.");
  await tutor.getByRole("timer").waitFor();
  assert.equal(await button(tutor, "Send").isDisabled(), true);
  await input(tutor).fill("Duplicate question");
  await input(tutor).press("Enter");
  await page.clock.fastForward(21_000);
  await tutor.getByText(/Local inference can take longer/).waitFor();
  assert.match(await tutor.getByRole("timer").innerText(), /2[1-9]s elapsed/);
  assert.equal(calls.chat.length, 1);
  await screenshot(page, "standalone-pending");
  await button(tutor, "Stop waiting").click();
  await tutor.getByText(/Stopped waiting. Ollama may still be working/).waitFor();
  assert.equal(await tutor.getByRole("timer").count(), 0);
  assert.equal(await button(tutor, "Retry").isDisabled(), true);
  assert.equal((await page.evaluate(() => window.tutorAborts)).length, 1);
  await button(tutor, "Refresh status").click();
  await tutor.getByText("Tutor busy").waitFor();
  assert.equal(await button(tutor, "Retry").isDisabled(), true);
  first.resolve();
  await button(tutor, "Refresh status").click();
  await tutor.getByText("Model installed · Ready").waitFor();
  await button(tutor, "Retry").click();
  await tutor.getByText("Retried answer").waitFor();
  assert.equal(await tutor.getByText("Late answer to discard").count(), 0);
  assert.deepEqual(calls.chat[0], calls.chat[1]);
});

test("manual retry recovers from offline, missing, busy, timeout and malformed responses", async t => {
  const failures = [
    [503, "OLLAMA_OFFLINE", /Local Ollama is offline/], [503, "MODEL_NOT_INSTALLED", /model is missing/],
    [429, "TUTOR_BUSY", /still working on a request/], [504, "INFERENCE_TIMEOUT", /reached its time limit/],
    [200, null, /unreadable or incomplete response/],
  ];
  const { page, calls } = await session(t, { initial: "#tutor", chat: (route, _, n) => {
    const failure = failures[n - 1];
    if (failure?.[1]) return route.fulfill({ status: failure[0], json: {
      detail: { code: failure[1], message: "Untrusted raw provider text" },
    } });
    return route.fulfill({ json: failure ? answer("") : {
      ...answer("Partial explanation"), finish_reason: "length", truncated: true,
    } });
  } });
  const tutor = panel(page);
  await submit(tutor, "Please explain.");
  for (const [index, failure] of failures.entries()) {
    await tutor.getByRole("alert").filter({ hasText: failure[2] }).waitFor();
    assert.equal(calls.chat.length, index + 1);
    assert.equal(await tutor.getByText(/Untrusted raw provider text/).count(), 0);
    await button(tutor, "Retry").click();
  }
  await tutor.getByText(/This answer reached the output limit/).waitFor();
  assert.equal(calls.chat.length, 6);
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith("/tutor/chat")),
    submit(tutor, "New question after partial answer."),
  ]);
  assert.deepEqual(calls.chat[6].history, []);
});

test("contextual prompts stay disabled until the tutor is ready after cancellation", async t => {
  const pending = defer();
  const sent = defer();
  const { page, calls } = await session(t, { initial: coursePath(roadmapId), ignoreAbort: true,
    status: (route, n) => route.fulfill({ json: availability(n === 1 ? "busy" : "ready") }),
    chat: async route => {
      sent.resolve();
      await pending.promise;
      return route.fulfill({ json: answer() });
    } });
  t.after(() => pending.resolve());
  const tutor = panel(page);
  const prompts = promptGroup(tutor).getByRole("button");
  await button(tutor, quickPrompts[1]).click();
  assert.equal(await input(tutor).inputValue(), quickPrompts[1]);
  assert.equal(calls.chat.length, 0);
  await button(tutor, "Send").click();
  await sent.promise;
  assert.equal(await prompts.and(tutor.locator(":disabled")).count(), quickPrompts.length);
  await button(tutor, "Stop waiting").click();
  assert.equal(await prompts.and(tutor.locator(":disabled")).count(), quickPrompts.length);
  await button(tutor, "Refresh status").click();
  await tutor.getByText("Tutor busy").waitFor();
  assert.equal(await prompts.and(tutor.locator(":disabled")).count(), quickPrompts.length);
  pending.resolve();
  await button(tutor, "Refresh status").click();
  await tutor.getByText("Model installed · Ready").waitFor();
  assert.equal(await prompts.and(tutor.locator(":enabled")).count(), quickPrompts.length);
  assert.equal(calls.chat.length, 1);
});

test("lesson and page navigation abort pending waits and suppress late answers", async t => {
  const pending = [defer(), defer()];
  const sent = [defer(), defer()];
  const { page, calls } = await session(t, { initial: coursePath(roadmapId), ignoreAbort: true,
    chat: async (route, _, n) => {
      if (n <= pending.length) {
        sent[n - 1].resolve();
        await pending[n - 1].promise;
      }
      return route.fulfill({ json: answer(n <= pending.length ? "Discard old answer" : "Answer in the current topic") });
    } });
  t.after(() => pending.forEach(item => item.resolve()));
  const tutor = panel(page);
  await button(tutor, quickPrompts[0]).click();
  await button(tutor, "Send").click();
  await sent[0].promise;
  await button(page, "Next Topic →").click();
  await tutor.getByText(/Select columns with intent/).waitFor();
  assert.equal(await tutor.getByRole("timer").count(), 0);
  await page.waitForFunction(() => window.tutorAborts.length === 1);
  pending[0].resolve();
  await button(tutor, quickPrompts[2]).click();
  await button(tutor, "Send").click();
  await sent[1].promise;
  await button(page, "← Back to courses").click();
  await tutor.waitFor({ state: "detached" });
  await page.waitForFunction(() => window.tutorAborts.length === 2);
  pending[1].resolve();
  await navigate(page, coursePath(roadmapId, "02"));
  await button(tutor, quickPrompts[0]).click();
  await button(tutor, "Send").click();
  await tutor.getByText("Answer in the current topic").waitFor();
  assert.equal(await tutor.getByText("Discard old answer").count(), 0);
  assert.deepEqual(calls.chat[2].history, []);
  assert.equal(calls.chat[2].context.topic_id, "topic-02");
});

test("both layouts contain long answers and code at desktop, laptop, tablet and mobile widths", async t => {
  for (const [width, height] of [[1440, 900], [1366, 768], [1024, 768], [390, 844]]) {
    await t.test(`${width}×${height}`, async sub => {
      const { page } = await session(sub, { initial: "#tutor", viewport: { width, height },
        chat: (route, _, n) => route.fulfill({ json: answer(n > 2 ? sample
          : "Long line: " + "W".repeat(900) + "\n\n```\n" + "x".repeat(1100) + "\n```") }) });
      const tutor = panel(page);
      for (const embedded of [false, true]) {
        if (embedded) await navigate(page, coursePath(customId));
        await submit(tutor, "A long code example, please.");
        await tutor.locator("pre").waitFor();
        assert.equal(await tutor.evaluate(node => node.scrollWidth > node.clientWidth + 1), false);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
        assert.equal(await tutor.locator("pre").evaluate(node => node.scrollWidth > node.clientWidth), true);
        if (width === 390) {
          await button(tutor, "Clear conversation").click();
          await screenshot(embedded ? tutor : page, embedded ? "embedded-mobile" : "standalone-mobile");
        }
      }
    });
  }
});

test("the browser sends up to three complete turns within the shared text budget", async t => {
  const { page, calls } = await session(t, { initial: "#tutor",
    chat: (route, _, n) => route.fulfill({ json: answer(n === 4 ? "a".repeat(1980) : "Answer " + n) }) });
  const tutor = panel(page);
  for (let n = 1; n <= 4; n++) {
    await submit(tutor, "Question " + n);
    await tutor.getByText(n === 4 ? "a".repeat(1980) : "Answer " + n, { exact: true }).waitFor();
  }
  assert.deepEqual(calls.chat[3].history.map(message => message.role), ["user", "assistant", "user", "assistant", "user", "assistant"]);
  await submit(tutor, "Question 5");
  await tutor.getByText("Answer 5", { exact: true }).waitFor();
  const history = calls.chat[4].history;
  assert.equal(history.length, 2);
  assert.ok(history.reduce((total, item) => total + [...item.content].length, 0) <= 2000);
  assert.deepEqual(history.slice(-2).map(message => message.role), ["user", "assistant"]);
});

test("navigating away aborts a pending status refresh", async t => {
  const hold = defer();
  const received = defer();
  const { page, calls } = await session(t, { initial: "#tutor", ignoreAbort: true,
    status: async route => {
      received.resolve();
      await hold.promise;
      return route.fulfill({ json: availability() });
    } });
  t.after(() => hold.resolve());
  const tutor = panel(page);
  await button(tutor, "Refresh status").click();
  await received.promise;
  await tutor.getByText("Checking local availability…").waitFor();
  await navigate(page, "#home");
  await tutor.waitFor({ state: "detached" });
  await page.waitForFunction(() => window.tutorAborts.length === 1);
  hold.resolve();
  await navigate(page, "#tutor");
  await tutor.getByText("Availability unchecked").waitFor();
  assert.equal(calls.status, 1);
  assert.equal(calls.chat.length, 0);
});
