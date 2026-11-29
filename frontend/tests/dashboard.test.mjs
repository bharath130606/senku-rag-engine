import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createServer } from "vite";
import { syllabusFor } from "./fixtures/syllabus.mjs";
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

const desktop = { width: 1440, height: 900 };
const mobile = { width: 390, height: 844 };

async function capture(surface, name) {
  if (process.env.ARIZON_CAPTURE_SCREENSHOTS !== "1") return;
  const path = fileURLToPath(new URL(`./screenshots/${name}.png`, import.meta.url));
  await surface.screenshot({ path, animations: "disabled" });
}

async function openPage(t, respond, { path = "#analyzer", seed, external = [], ...options } = {}) {
  const page = await browser.newPage({ serviceWorkers: "block", viewport: desktop, ...options });
  if (seed) await page.addInitScript(seed.fn, seed.arg);
  t.after(() => page.close());
  await page.route("**/*", (route) => {
    if (route.request().url().startsWith(baseUrl)) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await page.route("**/api/v1/analyze", respond);
  await page.route("**/api/v1/learning/syllabus", route =>
    route.fulfill({ json: syllabusFor(route.request().postDataJSON()) }));
  await page.goto(new URL(path, baseUrl).href);
  if (!page.url().includes("#home")) await page.getByRole("button", { name: "Analyze skills" }).waitFor();
  return page;
}

const analyze = (page) => page.getByRole("button", { name: "Analyze skills" }).click();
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
    await page.locator("#roadmap li h3").allTextContents(),
    generated.roadmap.items.map((s) => s.skill),
  );
  assert.match(
    await resultPanel(page, "Grounded explanation").innerText(),
    /E1\s+The role includes extracting features/,
  );
  const explanation = resultPanel(page, "Grounded explanation");
  assert.match(await explanation.innerText(), /Test provider · 1 evidence record/);
  assert.match(await explanation.innerText(), /joining event and feature tables\.\s+E1/);
  assert.match(await explanation.innerText(), /assemble a training dataset\.\s+E1/);
  // Edits are a draft for the next request. These results keep the submitted cohort.
  await page.getByLabel("Target role family").selectOption("DATA");
  await page.getByLabel("Target seniority").selectOption("Mid senior");
  assert.equal(await page.getByRole("heading", { name: "Why SQL?" }).count(), 1);
  assert.equal(await page.getByRole("status").textContent(), "Analysis complete");
  assert.match(await resultPanel(page, "Market overview").innerText(), /AI \/ Machine Learning · Associate/);
  await navigate(page, "Role Roadmaps");
  assert.match(await page.getByRole("main").innerText(), /AI \/ Machine Learning · Associate/);
  await navigate(page, "Skill Analyzer");
  assert.equal(await page.getByLabel("Target role family").inputValue(), "DATA");
  assert.equal(await page.getByLabel("Target seniority").inputValue(), "Mid senior");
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
  await capture(page, "desktop-pending");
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
    path: "/tests/fixtures/unmount.html#analyzer",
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
  for (const viewport of [desktop, { width: 1024, height: 768 }, { width: 768, height: 900 }, mobile, { width: 320, height: 640 }]) {
    await page.setViewportSize(viewport);
    const { width } = viewport;
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `overflow at ${width}px`,
    );
    const bar = await page.locator(".track").first().boundingBox();
    assert.ok(bar.width > 100 && bar.height > 0, `chart at ${width}px`);
    const profile = await resultPanel(page, "Profile console").boundingBox();
    const overview = await resultPanel(page, "Market overview").boundingBox();
    assert.ok(overview.y >= profile.y + profile.height, `results below the form at ${width}px`);
    const courses = resultPanel(page, "Recommended skill courses").getByRole("listitem");
    const [first, second, third] = await Promise.all([0, 1, 2].map((i) => courses.nth(i).boundingBox()));
    if (width >= 1280) {
      assert.ok(first.x + first.width <= second.x && second.x + second.width <= third.x);
      assert.equal(first.y, third.y);
    } else if (width < 768) {
      assert.ok(second.y >= first.y + first.height && third.y >= second.y + second.height);
    }
    const screenshot = { 1440: "desktop-results", 1024: "tablet-results", 390: "mobile-results" }[width];
    if (screenshot) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await capture(page, screenshot);
      if (width === desktop.width) await capture(resultPanel(page, "Recommended skill courses"), "recommended-courses");
    }
  }
});

const mockedResponse = (route) => route.fulfill({ json: generated });
const isFocused = (locator) => locator.evaluate((el) => document.activeElement === el);
const learningKey = "arizon.learning.v1";

async function navigate(page, label) {
  await page.getByRole("navigation").getByRole("link", { name: new RegExp(`^${label}\\b`, "i") }).click();
}

test("Arizon renders offline-safe brand assets and all supported analyzer options", async (t) => {
  const external = [];
  const page = await openPage(t, mockedResponse, { external });
  assert.match(await page.title(), /Arizon/);
  assert.match(await page.locator('meta[name="description"]').getAttribute("content"), /Arizon/);
  const favicon = await page.locator('link[rel~="icon"]').getAttribute("href");
  const url = new URL(favicon, baseUrl);
  assert.equal(url.origin, new URL(baseUrl).origin);
  const icon = await page.request.get(url.href);
  assert.ok(icon.ok());
  assert.match(await icon.text(), /<svg\b/);
  await page.getByRole("heading", { level: 1, name: /Skill Analyzer/i }).waitFor();
  assert.doesNotMatch(await page.locator("body").innerText(), /SENKU/i);
  assert.deepEqual(
    (await page.getByLabel("Target role family").locator("option").evaluateAll(
      (options) => options.map((option) => option.value),
    )).sort(),
    ["AI_ML", "ARCHITECTURE", "CLOUD", "DATA", "QA", "SECURITY", "SOFTWARE"],
  );
  assert.deepEqual(await page.getByLabel("Target seniority").locator("option").allTextContents(), ["Associate", "Mid senior"]);
  await analyze(page);
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.deepEqual(external, [], "every requested UI asset should be available locally");
});

test("a new learner sees zero activity and no enrollments through analysis and navigation", async (t) => {
  let calls = 0;
  const page = await openPage(t, (route) => {
    calls++;
    return mockedResponse(route);
  });
  await navigate(page, "Home");
  const tracker = resultPanel(page, "Learning consistency");
  const hero = resultPanel(page, "Resume learning");
  assert.match(await tracker.innerText(), /\b0 days\b/i);
  assert.match(await tracker.innerText(), /0 active days/i);
  assert.equal(await tracker.locator(".activity-day").count(), 56);
  assert.equal(await tracker.locator(".activity-day.is-active").count(), 0);
  await hero.getByRole("button", { name: /Explore Skill Analyzer/ }).click();
  const input = page.getByRole("textbox", { name: "Current skills" });
  await input.fill("Rust");
  await input.press("Enter");
  await input.fill("uncommitted entry");
  await navigate(page, "Role Roadmaps");
  await page.getByRole("heading", { name: "Your roadmap starts with an analysis" }).waitFor();
  await navigate(page, "My Courses");
  await page.getByRole("heading", { name: "No enrolled courses yet" }).waitFor();
  await page.getByRole("button", { name: "Go to skill analyzer" }).click();
  assert.equal(await input.inputValue(), "uncommitted entry");
  assert.ok(await page.getByRole("button", { name: "Remove Rust" }).isVisible());
  assert.equal(calls, 0);
  await analyze(page);
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  await navigate(page, "My Courses");
  await page.getByRole("heading", { name: "No enrolled courses yet" }).waitFor();
  for (const destination of ["Practice Arena", "Assessments"]) {
    const link = page.getByRole("navigation").getByRole("link", { name: new RegExp(destination) });
    assert.match(await link.innerText(), /Coming Soon/i);
    await link.click();
    await page.getByRole("heading", { name: destination, exact: true }).waitFor();
    assert.match(await page.getByRole("main").innerText(), /coming soon/i);
  }
  await navigate(page, "Skill Analyzer");
  assert.ok(await page.getByRole("heading", { name: "Why SQL?" }).isVisible());
  await navigate(page, "Home");
  assert.equal(await tracker.locator(".activity-day.is-active").count(), 0);
  assert.match(await tracker.innerText(), /0 active days/i);
  assert.equal(calls, 1);
});

test("course workspaces and the roadmap retain canonical identity, server order, priority and demand", async (t) => {
  // Keep a distinct server order so accidental client-side demand sorting is observable.
  const items = [2, 4, 0, 3, 1].map((index, order) => ({ ...generated.roadmap.items[index], sequence: order + 1 }));
  const fixture = { ...generated, roadmap: { ...generated.roadmap, items } };
  let calls = 0;
  const page = await openPage(t, (route) => {
    calls++;
    return route.fulfill({ json: fixture });
  });
  await analyze(page);
  const recommendations = resultPanel(page, "Recommended skill courses");
  const cards = recommendations.getByRole("listitem");
  await cards.first().waitFor();
  assert.deepEqual(await cards.getByRole("heading", { level: 3 }).allTextContents(), items.map((item) => item.skill));
  for (const [i, item] of items.entries()) {
    const card = cards.nth(i);
    const content = await card.innerText();
    assert.ok(content.includes(item.priority), content);
    assert.ok(content.includes(`${item.demand_percentage.toFixed(2)}%`), content);
    assert.ok(content.includes(`${item.job_demand} of ${item.total_postings} postings`), content);
    assert.match(content, /AI \/ Machine Learning · Associate/);
    assert.match(content, /Syllabus not generated/i);
    assert.ok(await card.getByRole("img", { name: "Not started" }).isVisible());
    assert.equal(await card.getByRole("progressbar").count(), 0);
  }
  const opener = cards.first().getByRole("button", { name: `Start learning · ${items[0].skill}` });
  await opener.click();
  const dialog = page.getByRole("region", { name: `${items[0].skill} learning workspace` });
  await dialog.waitFor();
  const preview = await dialog.innerText();
  assert.ok(preview.includes(items[0].priority));
  assert.ok(preview.includes(`${items[0].demand_percentage.toFixed(2)}%`));
  await dialog.getByRole("heading", { name: "Course curriculum" }).waitFor();
  assert.match(await dialog.innerText(), /0 of 10 topics/);
  assert.equal(await dialog.getByRole("button", { name: /^(Start|Resume|Enroll)/i }).count(), 0);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await isFocused(cards.first().getByRole("button", { name: `Resume learning · ${items[0].skill}` })));
  await navigate(page, "Role Roadmaps");
  const pathway = page.getByRole("list", { name: "Learning pathway" });
  assert.deepEqual(await pathway.getByRole("heading").allTextContents(), items.map((item) => item.skill));
  for (const [i, item] of items.entries()) {
    const step = await pathway.getByRole("listitem").nth(i).innerText();
    assert.ok(step.includes(item.priority));
    assert.ok(step.includes(`${item.demand_percentage.toFixed(2)}%`));
  }
  assert.match(await page.getByRole("main").innerText(), /proficiency/i);
  await page.getByRole("button", { name: "Back to analyzer" }).click();
  assert.ok(await recommendations.isVisible());
  assert.equal(calls, 1);
});

test("the desktop rail expands, persists, and navigates with accessible icons", async (t) => {
  const page = await openPage(t, mockedResponse);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const nav = page.getByRole("navigation");
  const expanded = await nav.boundingBox();
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  const collapsed = await nav.boundingBox();
  assert.ok(expanded.width - collapsed.width > 100);
  assert.ok(collapsed.width <= 76);
  await page.reload();
  await page.getByRole("button", { name: "Expand sidebar" }).waitFor();
  await navigate(page, "My Courses");
  await page.getByRole("heading", { level: 1, name: "My Courses" }).waitFor();
  assert.equal(await nav.getByRole("link", { name: "My Courses" }).getAttribute("aria-current"), "page");
  await navigate(page, "Skill Analyzer");
  await analyze(page);
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await capture(page, "desktop-collapsed");
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  assert.equal((await nav.boundingBox()).width, expanded.width);
});

test("the mobile modal navigation traps focus, blocks background focus and restores the opener", async (t) => {
  const page = await openPage(t, mockedResponse, { viewport: mobile });
  const opener = page.getByRole("button", { name: "Open navigation" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog");
  await drawer.waitFor();
  await capture(page, "mobile-navigation");
  assert.ok(await drawer.getByRole("button", { name: "Close navigation" }).isVisible());
  const keepsFocus = () => drawer.evaluate((el) => el.contains(document.activeElement));
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 9; i++) {
      await page.keyboard.press(key);
      assert.ok(await keepsFocus(), `focus escaped via ${key}`);
    }
  }
  await page.locator("#skill-entry").evaluate((input) => input.focus());
  assert.ok(await keepsFocus(), "background analyzer is inert");
  await page.keyboard.press("Escape");
  await drawer.waitFor({ state: "hidden" });
  assert.ok(await isFocused(opener));
  await opener.click();
  await drawer.getByRole("link", { name: "My Courses" }).click();
  await drawer.waitFor({ state: "hidden" });
  await page.getByRole("heading", { level: 1, name: "My Courses" }).waitFor();
  assert.ok(await isFocused(opener));
});

test("navigating during one pending request preserves the timer and the eventual results", async (t) => {
  const pending = Promise.withResolvers();
  let calls = 0;
  const page = await openPage(t, (route) => {
    calls++;
    pending.resolve(route);
  });
  await analyze(page);
  const route = await pending.promise;
  await page.getByRole("timer").waitFor();
  await navigate(page, "My Courses");
  await page.getByRole("heading", { name: "No enrolled courses yet" }).waitFor();
  await navigate(page, "Skill Analyzer");
  await page.getByRole("timer").waitFor();
  assert.ok(await page.getByRole("button", { name: "Analyzing profile…" }).isDisabled());
  await navigate(page, "Role Roadmaps");
  await route.fulfill({ json: generated });
  await page.getByRole("list", { name: "Learning pathway" }).getByRole("heading", { name: "SQL" }).waitFor();
  await navigate(page, "Skill Analyzer");
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  assert.equal(await page.getByRole("timer").count(), 0);
  assert.equal(calls, 1);
});

for (const stored of ["invalid JSON", '{"version":17,"enrollments":["future format"]}']) {
  test(`unrecognized learning data (${stored.startsWith("{") ? "future version" : "invalid JSON"}) stays intact and renders honest empty states`, async (t) => {
    const page = await openPage(t, mockedResponse, {
      seed: {
        fn: ([key, value]) => {
          localStorage.setItem(key, value);
          localStorage.setItem("other.app", "keep");
        },
        arg: [learningKey, stored],
      },
    });
    await navigate(page, "Home");
    assert.match(await resultPanel(page, "Learning consistency").innerText(), /0 active days/i);
    await navigate(page, "My Courses");
    await page.getByRole("heading", { name: "No enrolled courses yet" }).waitFor();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), learningKey), stored);
    assert.equal(await page.evaluate(() => localStorage.getItem("other.app")), "keep");
  });
}

test("compatible local records count distinct learning days and display only recorded enrollments", async (t) => {
  const page = await openPage(t, mockedResponse, {
    seed: {
      fn: (key) => {
        function dateKey(offset) {
          const date = new Date();
          date.setDate(date.getDate() + offset);
          return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
        }
        localStorage.setItem(key, JSON.stringify({
          version: 1,
          activity: [
            { kind: "topic_completed", date: dateKey(-1) },
            { kind: "checkpoint_submitted", date: dateKey(-1) },
            { kind: "topic_completed", date: dateKey(0) },
            { kind: "page_visit", date: dateKey(-2) },
          ],
          enrollments: [{ courseId: "ui-test-course", skill: "Matrix decomposition", status: "in_progress" }],
        }));
      },
      arg: learningKey,
    },
  });
  await navigate(page, "Home");
  const tracker = resultPanel(page, "Learning consistency");
  assert.match(await tracker.innerText(), /2 days/i);
  assert.match(await tracker.innerText(), /2 active days/i);
  assert.equal(await tracker.locator(".activity-day.is-active").count(), 2);
  await navigate(page, "My Courses");
  await page.getByRole("heading", { name: "Matrix decomposition" }).waitFor();
  assert.match(await page.getByRole("main").innerText(), /In progress/i);
  assert.equal(await page.getByRole("heading", { name: "No enrolled courses yet" }).count(), 0);
});

test("the dashboard stays usable when browser-local storage is inaccessible", async (t) => {
  const page = await openPage(t, mockedResponse, {
    seed: {
      fn: () => Object.defineProperty(window, "localStorage", {
        get() { throw new DOMException("Storage unavailable", "SecurityError"); },
      }),
    },
  });
  await navigate(page, "Home");
  assert.match(await resultPanel(page, "Learning consistency").innerText(), /0 active days/i);
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await navigate(page, "My Courses");
  await page.getByRole("heading", { name: "No enrolled courses yet" }).waitFor();
});
