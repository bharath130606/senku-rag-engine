import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createServer } from "vite";

let server;
let browser;

before(async () => {
  server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.SENKU_TEST_CHROMIUM,
  });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

const cases = [
  ["not_required", "success", "Explanation not required"],
  ["unavailable", "partial_success", "Explanation unavailable"],
];

for (const [explanationStatus, status, heading] of cases) {
  test(`renders the ${explanationStatus} explanation status`, async () => {
    const page = await browser.newPage();
    try {
      await page.route("**/api/v1/analyze", async (route) => {
        await route.fulfill({
          json: {
            status,
            explanation_status: explanationStatus,
            grounded_explanation: null,
            student: { matched_skills: [], unmatched_skills: [] },
            target_role: { family: "AI_ML", seniority: "Associate" },
            market_demand: { total_postings: 64, skills: [] },
            skill_gap_analysis: { skills: [] },
            roadmap: { items: [] },
            limitations: [],
          },
        });
      });
      await page.goto(server.resolvedUrls.local[0]);
      await page.getByRole("button", { name: "Analyze my profile" }).click();
      await page.getByRole("heading", { name: "Analysis limitations" }).waitFor();
      const renderedHeading = page.locator(".explanation-panel h3");
      assert.equal(await renderedHeading.textContent(), heading);
    } finally {
      await page.close();
    }
  });
}
