import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createServer } from "vite";
import { generated, notRequired, unavailable } from "./fixtures/analysis.mjs";

let server;
let browser;
let baseUrl;

before(async () => {
  server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
  await server.listen();
  baseUrl = server.resolvedUrls.local[0];
  browser = await chromium.launch({ executablePath: process.env.SENKU_TEST_CHROMIUM });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function openPage(t, respond, { path = "", ...options } = {}) {
  const page = await browser.newPage({ serviceWorkers: "block", ...options });
  t.after(() => page.close());
  await page.route("**/*", (route) => {
    if (route.request().url().startsWith(baseUrl)) return route.continue();
    return route.abort();
  });
  await page.route("**/api/v1/analyze", respond);
  await page.goto(new URL(path, baseUrl).href);
  await page.getByRole("button", { name: "Analyze my profile" }).waitFor();
  return page;
}

const analyze = (page) => page.getByRole("button", { name: "Analyze my profile" }).click();
const resultPanel = (page, name) => page.getByRole("region", { name, exact: true });

test("shows the submitted cohort, API metrics, ordered roadmap and grounded evidence", async (t) => {
  let request;
  const page = await openPage(t, (route) => {
    assert.equal(route.request().method(), "POST");
    request = route.request().postDataJSON();
    return route.fulfill({ json: generated });
  });
  assert.equal(await page.getByRole("status").textContent(), "Awaiting analysis");
  await analyze(page);
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  assert.deepEqual(request, {
    current_skills: generated.student.current_skills,
    target_role_family: "AI_ML",
    target_seniority: "Associate",
  });
  assert.equal(await page.getByRole("status").textContent(), "Analysis complete");
  assert.deepEqual(await page.locator(".metric > strong").allTextContents(), ["120", "4", "5"]);
  assert.match(
    await resultPanel(page, "Market overview").innerText(),
    /AI \/ Machine Learning · Associate/,
  );
  assert.match(await resultPanel(page, "Market demand").innerText(), /84 \/ 120 postings/);
  assert.match(
    await resultPanel(page, "Skill gap analysis").innerText(),
    /Unmatched inputs\s+PostgreSQL/,
  );
  assert.deepEqual(
    await page.locator("#roadmap li strong").allTextContents(),
    generated.roadmap.items.map((s) => s.skill),
  );
  assert.match(
    await resultPanel(page, "Grounded explanation").innerText(),
    /E1\s+The role includes extracting features/,
  );
  // Editing the submitted profile clears the old cohort before running a new analysis.
  await page.getByLabel("Target role family").selectOption("DATA");
  assert.equal(await page.getByRole("heading", { name: "Why SQL?" }).count(), 0);
  assert.equal(await page.getByRole("status").textContent(), "Awaiting analysis");
});

for (const [fixture, heading] of [
  [notRequired, "Explanation not required"],
  [unavailable, "Explanation unavailable"],
]) {
  test(`renders the ${fixture.explanation_status} explanation status and deterministic results`, async (t) => {
    const page = await openPage(t, (route) => route.fulfill({ json: fixture }));
    await analyze(page);
    await page.getByRole("heading", { name: "Analysis limitations" }).waitFor();
    await resultPanel(page, "Grounded explanation")
      .getByRole("heading", { name: heading, exact: true })
      .waitFor();
    assert.equal(await page.locator(".metric > strong").first().textContent(), "120");
    assert.match(await resultPanel(page, "Skill gap analysis").innerText(), /Python/);
    assert.equal(await page.locator("#roadmap li").count(), fixture.roadmap.items.length);
    if (fixture === unavailable) {
      assert.match(await page.getByRole("status").innerText(), /Results ready/);
      assert.match(await page.locator("#roadmap").innerText(), /SQL/);
    } else {
      assert.match(await page.locator("#roadmap").innerText(), /No missing skills/);
      assert.equal(await page.getByRole("alert").count(), 0);
    }
  });
}

test("validates empty input and accepts keyboard skill entry without duplicate chips", async (t) => {
  let requests = 0;
  const page = await openPage(t, (route) => {
    requests++;
    return route.fulfill({ json: generated });
  });
  for (const skill of generated.student.current_skills) {
    await page.getByRole("button", { name: `Remove ${skill}` }).click();
  }
  await analyze(page);
  const input = page.getByRole("textbox", { name: "Current skills" });
  assert.match(await page.getByRole("alert").innerText(), /Add at least one/);
  assert.ok(await input.evaluate((el) => document.activeElement === el));
  await input.fill(" Python ");
  await input.press("Enter");
  await input.fill("python");
  await page.getByRole("button", { name: "Add skill" }).click();
  assert.equal(await page.getByRole("alert").count(), 0);
  assert.equal(await page.getByRole("button", { name: /^Remove / }).count(), 1);
  assert.equal(requests, 0);
});

// Observe the request timer separately from Vite's development-server timers.
async function trackIntervals(page) {
  await page.evaluate(() => {
    const start = window.setInterval.bind(window);
    const stop = window.clearInterval.bind(window);
    window.requestTimers = new Set();
    window.setInterval = (callback, delay, ...args) => {
      const id = start(callback, delay, ...args);
      if (delay === 1000) window.requestTimers.add(id);
      return id;
    };
    window.clearInterval = (id) => {
      window.requestTimers.delete(id);
      stop(id);
    };
  });
}
const timerCount = (page) => page.evaluate(() => window.requestTimers.size);

test("one pending request shows skeletons, actual elapsed time and a long-wait message, then stops its timer", async (t) => {
  let calls = 0;
  const pending = Promise.withResolvers();
  const page = await openPage(t, (route) => {
    calls++;
    pending.resolve(route);
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await trackIntervals(page);
  // Two synchronous submits also exercise the guard before a disabled button can re-render.
  await page.locator("form").evaluate((form) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  const route = await pending.promise;
  await page.getByRole("timer").waitFor();
  assert.ok(await page.getByRole("button", { name: "Analyzing profile…" }).isDisabled());
  assert.equal(await page.locator("#results").getAttribute("aria-busy"), "true");
  assert.equal(await page.locator(".skeleton-metric").count(), 3);
  assert.equal(
    await page.locator(".spinner").evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  assert.equal(await page.locator(".demand-list, .roadmap-list").count(), 0);
  assert.equal(await timerCount(page), 1);
  await page.clock.fastForward(21000);
  assert.match(await page.getByRole("timer").textContent(), /^21s$/);
  await page.getByText(/taking longer than usual/).waitFor();
  assert.equal(calls, 1);
  await route.fulfill({ json: generated });
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  assert.equal(await timerCount(page), 0);
  assert.equal(await page.getByRole("timer").count(), 0);
  assert.equal(await page.locator("#results").getAttribute("aria-busy"), "false");
});

for (const failure of ["network", "server"]) {
  test(`${failure} failure keeps input, hides response details, stops timing and waits for manual retry`, async (t) => {
    const messages = [];
    const first = Promise.withResolvers();
    const page = await openPage(t, (route) => {
      messages.push(route.request().postDataJSON());
      if (messages.length > 1) return route.fulfill({ json: unavailable });
      first.resolve(route);
    });
    await page.clock.install();
    await trackIntervals(page);
    await page.getByRole("textbox", { name: "Current skills" }).fill("custom skill");
    await analyze(page);
    const firstRoute = await first.promise;
    await page.getByRole("timer").waitFor();
    assert.equal(await timerCount(page), 1);
    if (failure === "network") await firstRoute.abort("failed");
    else await firstRoute.fulfill({ status: 503, json: { detail: "PRIVATE_DIAGNOSTIC_SENTINEL" } });
    assert.match(
      await page.getByRole("alert").innerText(),
      failure === "network" ? /connection/ : /retry in a moment/,
    );
    await page.clock.fastForward(60000);
    assert.equal(messages.length, 1);
    assert.equal(await timerCount(page), 0);
    assert.equal(await page.getByRole("timer").count(), 0);
    assert.equal(await page.getByText("PRIVATE_DIAGNOSTIC_SENTINEL").count(), 0);
    assert.ok(await page.getByRole("button", { name: "Remove custom skill" }).isEnabled());
    await page.getByRole("button", { name: "Retry analysis" }).click();
    await page.getByRole("heading", { name: "Explanation unavailable" }).waitFor();
    assert.equal(messages.length, 2);
    assert.deepEqual(messages[0], messages[1]);
    assert.ok(messages[0].current_skills.includes("custom skill"));
    assert.equal(await page.getByRole("alert").count(), 0);
  });
}

test("unmount clears the active timer and aborts the request", async (t) => {
  const pending = Promise.withResolvers();
  const page = await openPage(t, (route) => pending.resolve(route), {
    path: "/tests/fixtures/unmount.html",
  });
  await trackIntervals(page);
  await page.evaluate(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = (url, options) => {
      window.analysisSignal = options.signal;
      return fetch(url, options);
    };
  });
  await analyze(page);
  await pending.promise;
  await page.getByRole("timer").waitFor();
  assert.equal(await timerCount(page), 1);
  await page.getByRole("button", { name: "Close dashboard" }).click();
  assert.equal(await timerCount(page), 0);
  assert.equal(await page.evaluate(() => window.analysisSignal.aborted), true);
});

test("desktop, tablet and mobile retain readable demand bars and fit the viewport", async (t) => {
  const page = await openPage(t, (route) => route.fulfill({ json: generated }));
  await analyze(page);
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `overflow at ${width}px`,
    );
    const bar = await page.locator(".track").first().boundingBox();
    assert.ok(bar.width > 100 && bar.height > 0, `chart at ${width}px`);
    const profile = await resultPanel(page, "Skill profile").boundingBox();
    const overview = await resultPanel(page, "Market overview").boundingBox();
    assert.ok(
      width <= 760
        ? overview.y >= profile.y + profile.height
        : overview.x >= profile.x + profile.width,
    );
  }
});
