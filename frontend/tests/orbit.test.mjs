import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { generated } from "./fixtures/analysis.mjs";
import { lessonRoute, mockReview, tutorAnswer } from "./fixtures/orbit.mjs";

let server, browser, origin;
const captures = process.env.ARIZON_ORBIT_EVIDENCE;
const axe = process.env.ARIZON_ORBIT_AXE;
const viewports = [[2560,1440], [1920,1080], [1536,864], [1366,768], [1280,720], [768,1024], [390,844], [320,568]];
before(async () => {
  server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
  await server.listen();
  origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({ executablePath: process.env.SENKU_TEST_CHROMIUM });
  if (captures) await mkdir(captures, { recursive: true });
});
after(async () => { await browser?.close(); await server?.close(); });

async function session(t, hash = "#home") {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce", serviceWorkers: "block" });
  t.after(() => page.close());
  page.setDefaultTimeout(7000);
  await mockReview(page, origin);
  await page.goto(origin + hash);
  await page.getByRole("main").waitFor();
  await page.evaluate(() => document.fonts.ready);
  return page;
}
async function navigate(page, hash, heading) {
  await page.evaluate(value => { location.hash = value; }, hash);
  await page.getByRole("heading", { name: heading, exact: true }).first().waitFor();
}
async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
const viewportFits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const box = locator => locator.boundingBox();
const mainWidth = page => page.locator("main").evaluate(el => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight));

const routes = [
  ["home", "#home", "LEARN BEYOND LIMITS"], ["analyzer","#analyzer","Skill Analyzer"],
  ["generator","#generator","Course Generator"], ["library","#courses","My Courses"],
  ["workspace",lessonRoute,"Sort and limit results"], ["tutor-welcome","#tutor","Understand more. Think further."],
  ["tutor-conversation","#tutor","Arizon AI Tutor"], ["roadmaps","#roadmaps","Role Roadmaps"],
  ["practice","#practice","Build through practice."], ["assessments","#assessments","Understand through evaluation."],
];

test("all ten review states reflow at eight device sizes with one visible page heading", async t => {
  const page = await session(t, "#analyzer");
  await page.getByRole("button", { name: "Analyze skills" }).click();
  await page.getByRole("heading", { name: "Why SQL?" }).waitFor();
  const findings = [];
  for (const [state, hash, heading] of routes) {
    await navigate(page, hash, heading);
    if (state === "generator") {
      await page.getByLabel("What do you want to learn?").fill("SQL for product analytics");
      await page.getByLabel("Learning goal").fill("Explore a product dataset");
    }
    if (state === "tutor-welcome") await page.getByRole("button", { name: "Refresh status" }).click();
    if (state === "tutor-conversation") {
      await page.getByLabel("Your question").fill("Why does the grain of a table matter?");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await page.locator(".tutor-answer pre").waitFor();
    }
    for (const [width,height] of viewports) {
      await resize(page, width, height);
      await page.evaluate(() => window.scrollTo(0,0));
      assert.ok(await viewportFits(page), `${state} overflows at ${width}×${height}`);
      assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
      const capture = width === 1920 || (width === 1366 && ["home","analyzer","tutor-welcome","workspace","generator"].includes(state))
        || (width === 768 && state === "workspace")
        || (width === 390 && ["home","analyzer","tutor-welcome","workspace","tutor-conversation","roadmaps"].includes(state));
      if (captures && capture) {
        await page.mouse.move(0,0);
        await page.screenshot({ path: join(captures,`${state}-${width}.jpg`), type: "jpeg", quality: 88, animations: "disabled" });
        if (state === "analyzer" && width === 1920) {
          await page.locator(".home-market-detail").screenshot({ path: join(captures,"analyzer-demand.jpg"), quality: 88 });
          await page.locator(".explanation-panel").screenshot({ path: join(captures,"analyzer-evidence.jpg"), quality: 88 });
          await page.evaluate(() => window.scrollTo(0,0));
        }
      }
      if (axe && (width === 1920 || width === 390)) {
        if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: axe });
        const issues = await page.evaluate(async () => {
          const { violations } = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"] } });
          return violations.map(({id,nodes}) => ({ id, nodes: nodes.map(n => [n.target,n.failureSummary]) }));
        });
        findings.push({ state, width, issues });
      }
    }
  }
  if (axe && captures) await writeFile(join(captures,"accessibility.json"), JSON.stringify(findings,null,2));
  assert.deepEqual(findings.filter(f => f.issues.length), [], "WCAG scan findings");
});

test("display headings use the responsive Inter scale and keep clear of their artwork", async t => {
  const page = await session(t);
  const examples = [
    { hash: "#home", name: "LEARN BEYOND LIMITS", art: ".eclipse-signature", sizes: [[80,88], [64,76], [38,44], [38,44]] },
    { hash: "#analyzer", name: "Skill Analyzer", art: ".home-heading .feature-art", sizes: [[56,64], [44,52], [32,38], [32,38]] },
    { hash: "#tutor", name: "Understand more. Think further.", art: ".neural-welcome .feature-art", sizes: [[56,64], [44,52], [34,40], [34,40]] },
  ];
  for (const { hash, name, art, sizes } of examples) {
    await navigate(page, hash, name);
    const heading = page.getByRole("heading", { name, exact: true }).first();
    for (const [index, [width, height]] of [[1920,1080], [1366,768], [390,844], [320,568]].entries()) {
      await resize(page, width, height);
      const result = await heading.evaluate((element, selector) => {
        const style = getComputedStyle(element);
        const artwork = document.querySelector(selector);
        const matrix = artwork.getScreenCTM();
        const { x, y, width, height } = artwork.getBBox();
        const start = new DOMPoint(x, y).matrixTransform(matrix);
        const end = new DOMPoint(x + width, y + height).matrixTransform(matrix);
        const range = document.createRange();
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const lines = new Set();
        let overlap = false;
        let clipped = false;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent.trim()) continue;
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            lines.add(Math.round(rect.top));
            overlap ||= rect.left < end.x && rect.right > start.x && rect.top < end.y && rect.bottom > start.y;
            clipped ||= rect.left < 0 || rect.right > innerWidth;
          }
        }
        return { family: style.fontFamily, weight: Number(style.fontWeight), size: parseFloat(style.fontSize),
          opticalSize: style.fontVariationSettings, loaded: document.fonts.check(`${style.fontWeight} ${style.fontSize} Inter`),
          overlap, clipped, lines: lines.size };
      }, art);
      const [min, max] = sizes[index];
      const context = `${name} at ${width}×${height}`;
      assert.ok(result.size >= min && result.size <= max, `${context} is ${result.size}px`);
      assert.match(result.family, /^Inter\b/, context);
      assert.ok(result.loaded && result.weight >= 800, context);
      assert.equal(result.opticalSize, '"opsz" 32', context);
      assert.ok(!result.overlap && !result.clipped, context);
      if (width >= 390 && hash !== "#analyzer") assert.equal(result.lines, 2, context);
    }
  }

  await page.addStyleTag({ content: ":root { font-size: 150%; }" });
  for (const { hash, name } of examples) {
    await navigate(page, hash, name);
    assert.ok(await viewportFits(page), `${name} overflows at 320px with larger default text`);
  }
  await navigate(page, "#tutor", "Arizon AI Tutor");
  await page.getByRole("button", { name: "Refresh status" }).focus();
  await page.keyboard.press("Tab");
  const field = page.getByLabel("Your question");
  assert.ok(await field.evaluate(element => element.matches(":focus-visible")
    && getComputedStyle(element).outlineStyle === "solid"
    && parseFloat(getComputedStyle(element).fontSize) >= 27));
});

test("the capsule and library respond independently at their viewport and content thresholds", async t => {
  const page = await session(t, "#courses");
  const rail = page.locator(".orbit-sidebar");
  for (const width of [767,768,1279,1280]) {
    await resize(page,width,900);
    if (width < 768) {
      assert.equal(await rail.isVisible(), false);
      assert.ok(await page.getByRole("button",{ name: "Open navigation" }).isVisible());
    } else {
      assert.equal((await box(rail)).width, width < 1280 ? 72 : 240);
    }
  }
  for (const available of [639,640,899,900,1271,1272]) {
    await resize(page, 2000,900);
    const chrome = 2000 - await mainWidth(page);
    await resize(page,chrome+available,900);
    // The rail itself adapts across 1280px. Use its current width to hit the exact content boundary.
    await resize(page,page.viewportSize().width + available - await mainWidth(page),900);
    assert.equal(await mainWidth(page), available);
    const grid = page.locator(".library-grid");
    const columns = await grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    assert.equal(columns, available >= 1272 ? 4 : available >= 900 ? 3 : 1);
    const card = grid.locator(".enrolled-course").first();
    const cover = await box(card.locator(".course-cover"));
    const copy = await box(card.locator(".library-course-body"));
    if (available >= 640 && available < 900) assert.ok(copy.x >= cover.x + cover.width - 1);
    else assert.ok(copy.y >= cover.y + cover.height - 1);
  }
});

test("curriculum stays reachable and the player, tutor draft and in-flight chat survive workstation reflow", async t => {
  const page = await session(t, lessonRoute);
  await page.getByRole("heading", { name: "Sort and limit results" }).waitFor();
  const dock = page.locator(".curriculum-panel");
  await resize(page,1366,768);
  await page.evaluate(() => window.scrollTo(0,600));
  if (captures) await page.screenshot({path:join(captures,"workspace-dock-1366.jpg"),quality:88});
  const pos = await box(dock);
  assert.ok(pos.y >= 0 && pos.y <= 20 && pos.y + pos.height <= 769);
  const menu = dock.getByRole("navigation", { name: "Course curriculum" });
  assert.ok(await menu.evaluate(el => el.scrollHeight > el.clientHeight));
  await menu.getByRole("button", {name:"Mini checkpoint"}).focus();
  assert.ok(await menu.evaluate(el => el.scrollTop > 0));
  const pageScroll = await page.evaluate(() => scrollY);
  await menu.evaluate(el => el.scrollTo(0,0));
  assert.equal(await page.evaluate(() => scrollY), pageScroll);
  await page.evaluate(() => {
    window.YT = { Player: class { constructor(_, options) { options.events.onReady(); } destroy() {} } };
  });
  await page.route("https://www.youtube.com/embed/**", r => r.fulfill({ body: "<title>Fixture player</title>", contentType: "text/html" }));
  await page.getByLabel("Paste YouTube URL").fill("https://youtu.be/Ab_cd-12345");
  await page.getByRole("button", {name: "Load video"}).click();
  const frame = await page.locator(".video-stage iframe").elementHandle();
  const question = page.getByLabel("Your question");
  await question.fill("Draft about this lesson");
  let calls = 0, release, received;
  const hold = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { received = resolve; });
  t.after(release);
  await page.route("**/api/v1/tutor/chat", async r => { calls++; received(); await hold; await r.fulfill({ json: tutorAnswer }); });
  for (const available of [1600,1599,1200,1199,900,899]) {
    const chrome = page.viewportSize().width - await mainWidth(page);
    await resize(page,available + chrome,800);
    await resize(page,page.viewportSize().width + available - await mainWidth(page),800);
    assert.equal(await mainWidth(page),available);
    const video = await box(page.locator(".video-card")), lens = await box(page.locator(".cheat")), tutor = await box(page.locator(".tutor-panel"));
    if (available >= 1600) assert.ok(tutor.x >= video.x + video.width);
    else if (available >= 1200) assert.ok(lens.x >= video.x + video.width);
    else assert.ok(lens.y >= video.y + video.height);
    assert.equal(await dock.getByRole("button", {name:/Course curriculum/}).isVisible(),available < 900);
    assert.ok(await frame.evaluate(node => node.isConnected));
    assert.equal(await question.inputValue(),"Draft about this lesson");
  }
  await question.press("Enter");
  await started;
  for (const [w,h] of [[2560,1440],[390,844],[320,430]]) {
    await resize(page,w,h);
    assert.ok(await page.getByRole("button",{name:"Stop waiting"}).isVisible());
    assert.equal(await page.locator(".tutor-panel").count(),1);
    assert.ok(await frame.evaluate(node => node.isConnected));
    assert.ok(await viewportFits(page));
  }
  release();
  await page.locator(".tutor-answer").waitFor();
  assert.equal(calls,1);
});

test("gateway links, logo crossover, binary calendar and roadmap quantities reflect the design and returned data", async t => {
  const page = await session(t);
  assert.deepEqual(await page.locator(".gateway").evaluateAll(links => links.map(link => link.hash)),["#analyzer","#generator","#tutor"]);
  assert.equal(await page.locator(".activity-day").count(),56);
  assert.equal(await page.locator(".activity-day.is-active").count(),4);
  const mark = page.locator(".eclipse-signature");
  assert.equal(await mark.locator("mask path").getAttribute("stroke-width"), "11");
  assert.equal(await mark.locator("circle").getAttribute("fill"), "#9BFFF0");
  assert.equal(await mark.locator("circle").evaluate(c => c.parentElement.getAttribute("transform")), "rotate(-28 170 110)");
  assert.ok(await page.locator("[id]").evaluateAll(els => new Set(els.map(el => el.id)).size === els.length));
  assert.equal(await mark.evaluate(el => getComputedStyle(el).animationName),"none");
  await navigate(page, "#analyzer","Skill Analyzer");
  await page.getByRole("button",{name:"Analyze skills"}).click();
  await page.getByRole("heading",{name:"Why SQL?"}).waitFor();
  await navigate(page, "#roadmaps","Role Roadmaps");
  const widths = await page.locator(".role-pathway .track i").evaluateAll(els => els.map(el => 100 * el.offsetWidth / el.parentElement.offsetWidth));
  [70,50,40,35,30].forEach((expected,i) => assert.ok(Math.abs(widths[i]-expected)<1));
  assert.equal(await page.locator(".role-pathway :is(button,a)").count(),0);
});

test("the visible tutor counter uses trimmed Unicode characters and the same limit as Send", async t => {
  const page = await session(t, "#tutor");
  const field = page.getByLabel("Your question"), send = page.getByRole("button",{name:"Send",exact:true});
  await field.fill("  😀a  ");
  assert.equal(await page.locator(".composer-label span").textContent(),"2 / 1,500");
  await field.fill("𝛼".repeat(1499) + "x");
  assert.ok(await send.isEnabled());
  await field.fill("é".repeat(1501));
  assert.ok(await send.isDisabled());
  assert.ok(await page.getByText(/Shorten your question/).isVisible());
});

async function contentWidth(page, target) {
  await resize(page,1920,1000);
  for (let i = 0; i < 4; i++) {
    const delta = target - await mainWidth(page);
    if (!delta) return;
    await resize(page,page.viewportSize().width + delta,1000);
  }
  assert.equal(await mainWidth(page),target);
}

test("analyzer, creative lab, tutor and pathway switch composition at their usable-width boundaries", async t => {
  const page = await session(t,"#analyzer");
  await page.getByRole("button",{name:"Analyze skills"}).click();
  await page.getByRole("heading",{name:"Why SQL?"}).waitFor();
  for (const width of [767,768,1599,1600]) {
    await contentWidth(page,width);
    const profile = await box(page.locator(".profile")), results = await box(page.locator(".home-results"));
    if (width >= 1600) assert.ok(results.x >= profile.x + profile.width);
    else assert.ok(results.y >= profile.y + profile.height);
    if (width <= 768) {
      const role = await box(page.locator("#role")), seniority = await box(page.locator("#seniority"));
      assert.equal(role.y === seniority.y,width === 768);
    }
    assert.ok(await viewportFits(page));
  }
  await navigate(page,"#generator","Course Generator");
  for (const width of [759,760,1099,1100]) {
    await contentWidth(page,width);
    const intro = await box(page.locator(".creative-intro")), form = await box(page.locator(".generator-form")), gallery = await box(page.locator(".generated-courses"));
    if (width >= 1100) assert.ok(form.x >= intro.x + intro.width && gallery.y >= form.y + form.height);
    else if (width >= 760) assert.ok(form.y >= intro.y + intro.height && gallery.x >= form.x + form.width);
    else assert.ok(gallery.y >= form.y + form.height && form.y >= intro.y + intro.height);
  }
  await navigate(page,"#tutor","Arizon AI Tutor");
  for (const width of [1279,1280]) {
    await contentWidth(page,width);
    const status = await box(page.locator(".tutor-availability")), chat = await box(page.locator(".tutor-chat"));
    if (width >= 1280) assert.ok(status.x >= chat.x + chat.width);
    else assert.ok(chat.y >= status.y + status.height);
  }
  await navigate(page,"#roadmaps","Role Roadmaps");
  const step = page.locator(".role-pathway li").first();
  for (const width of [479,480,759,760,1099,1100]) {
    await contentWidth(page,width);
    const detail = await box(step.locator(".pathway-detail")), demand = await box(step.locator(".pathway-demand"));
    const priority = await box(step.locator(".pathway-priority"));
    assert.equal((await box(step.locator(".pathway-step"))).width,width < 480 ? 32 : width < 1100 ? 40 : 48);
    if (width < 760) assert.ok(demand.y >= detail.y + detail.height);
    else assert.ok(demand.x >= detail.x + detail.width);
    if (width < 480) assert.ok(priority.y >= demand.y + demand.height);
    assert.ok(await viewportFits(page));
  }
});

test("a roadmap with different posting denominators shows each denominator and omits the shared count", async t => {
  const page = await session(t,"#analyzer");
  const response = structuredClone(generated);
  response.roadmap.items[0].total_postings = 200;
  response.roadmap.items[0].demand_percentage = 42;
  await page.route("**/api/v1/analyze", r => r.fulfill({ json: response }));
  await page.getByRole("button",{name:"Analyze skills"}).click();
  await page.getByRole("heading",{name:"Why SQL?"}).waitFor();
  await navigate(page,"#roadmaps","Role Roadmaps");
  assert.doesNotMatch(await page.locator(".roadmap-facts").innerText(), /cohort postings/);
  assert.match(await page.locator(".role-pathway li").first().innerText(), /84 of 200 postings/);
});

test("reading earlier tutor turns preserves scroll position, and Copy answer reports success and fallback", async t => {
  const page = await session(t,"#tutor");
  const firstAnswer = Array.from({length:20},(_,i) => `Example ${i+1}. Each row represents one observation. Identify its grain before aggregating the data.`).join("\n\n");
  let turn = 0;
  await page.route("**/api/v1/tutor/chat",route => route.fulfill({json:{...tutorAnswer, answer: ++turn === 1 ? firstAnswer : `Follow-up ${turn}`}}));
  const input = page.getByLabel("Your question");
  const ask = async question => { await input.fill(question); await input.press("Enter"); };
  await ask("Show me several examples.");
  const list = page.getByRole("list",{name:"Tutor conversation"});
  const copy = list.getByRole("button",{name:"Copy answer"}).first();
  await copy.waitFor();
  const distance = () => list.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
  assert.ok(await distance() < 2);
  await page.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:new URL(origin).origin});
  await copy.click();
  await list.getByText("Answer copied.",{exact:true}).waitFor();
  assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g,"\n"),firstAnswer);
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error("Clipboard unavailable in fixture"); }; });
  await copy.click();
  await list.getByText("Could not copy. You can select and copy the answer.").waitFor();
  await list.evaluate(el => { el.scrollTop=0; el.dispatchEvent(new Event("scroll")); });
  assert.ok(await distance() > 100);
  await ask("What does that mean for counts?");
  await list.getByText("Follow-up 2",{exact:true}).waitFor({state:"attached"});
  assert.ok(await list.evaluate(el => el.scrollTop < 2));
  await list.evaluate(el => { el.scrollTop=el.scrollHeight; el.dispatchEvent(new Event("scroll")); });
  await ask("Give me a final example.");
  await list.getByText("Follow-up 3",{exact:true}).waitFor({state:"attached"});
  assert.ok(await distance() < 2);
});

test("all five library filters preserve origin, zero progress, empty groups and legacy enrollment", async t => {
  const page = await session(t,"#courses");
  await page.evaluate(() => {
    const data=JSON.parse(localStorage.getItem("arizon.learning.v2"));
    data.enrollments.find(e=>e.course?.origin==="custom").completed=[];
    localStorage.setItem("arizon.learning.v2",JSON.stringify(data));
  });
  await page.reload();
  const cards=page.getByRole("list",{name:"Enrolled courses"}).getByRole("listitem");
  for (const [label,count] of [["Roadmap courses",1],["Custom courses",1],["Completed",0],["In progress",3],["All courses",3]]) {
    await page.getByRole("button",{name:label,exact:true}).click();
    assert.equal(await cards.count(),count);
    if (!count) assert.ok(await page.getByText("No courses in this group.").isVisible());
    if (label==="Custom courses") assert.match(await cards.innerText(),/0 of 10 topics complete/);
  }
  const legacy=cards.filter({hasText:"Relational modeling"});
  assert.match(await legacy.innerText(),/target context unavailable/);
  assert.equal(await legacy.getByRole("button").count(),0);
});
