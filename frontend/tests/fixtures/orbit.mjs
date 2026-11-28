// Used exclusively in isolated browser contexts for responsive tests and review captures.
import { generated } from "./analysis.mjs";
import { syllabusFor } from "./syllabus.mjs";

const target = { skill_name: "SQL", target_role_family: "AI_ML", target_seniority: "Associate" };
export const roadmapId = JSON.stringify(["roadmap","sql","AI_ML","Associate",1]);
export const lessonRoute = "#/learn/" + encodeURIComponent(roadmapId) + "/topic-04";

export function visualRecord() {
  const roadmap = syllabusFor(target);
  roadmap.course.origin = "roadmap";
  const custom = structuredClone(roadmap);
  const goal = "Explore a product dataset";
  custom.course = { origin: "custom", title: "SQL for product analytics", subject: "SQL for product analytics", learning_level: "beginner", learning_goal: goal };
  custom.grounding = { type: "ai_generated", market_evidence_available: false };
  delete custom.evidence;
  for (const topic of custom.topics) delete topic.evidence_ids;
  const customId = JSON.stringify(["custom","sql for product analytics","beginner",goal.toLowerCase(),1]);
  const enrollment = { enrolledAt: "2026-06-01T12:00:00Z", lastStudiedAt: "2026-06-15T10:00:00Z", checkpoint: null };
  return {
    version: 2, claims: {}, lessonVideos: {}, syllabi: { [roadmapId]: roadmap, [customId]: custom },
    enrollments: [
      { ...enrollment, courseId: roadmapId, course: roadmap.course, lastTopic: "topic-04",
        market: { priority: "P1", job_demand: 84, total_postings: 120, demand_percentage: 70 },
        completed: ["topic-01", "topic-02", "topic-03"] },
      { ...enrollment, courseId: customId, course: custom.course, lastTopic: "topic-02", completed: ["topic-01"], lastStudiedAt: "2026-06-14T12:00:00Z" },
      { courseId: "legacy-modeling", skill: "Relational modeling", status: "in_progress" },
    ],
    activity: ["2026-06-01","2026-06-13","2026-06-14","2026-06-15"].map(date => ({ date, kind: "topic_completed" })),
  };
}

export const readyModel = { status: "ready", provider: "ollama", model: "qwen2.5:7b", local_only: true, model_installed: true, busy: false };
export const tutorAnswer = { status: "success", provider: "ollama", model: "qwen2.5:7b", duration_ms: 125.5,
  request_id: "synthetic-review", finish_reason: "stop", truncated: false,
  answer: "A row represents one observation. Before you aggregate a table, identify what each observation describes.\n\nFor an orders table, check whether a row represents an entire order or a single line item. Counting rows gives you a different result in each case.\n\n```sql\nSELECT COUNT(DISTINCT order_id) FROM orders;\n```",
};

export async function mockReview(page, base) {
  await page.clock.setFixedTime(new Date("2026-06-15T12:00:00Z"));
  await page.addInitScript(data => {
    if (!localStorage.getItem("arizon.learning.v2")) localStorage.setItem("arizon.learning.v2", JSON.stringify(data));
  }, visualRecord());
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin
    ? route.continue() : route.abort());
  await page.route("**/api/v1/analyze", route => route.fulfill({ json: generated }));
  await page.route("**/api/v1/tutor/status", route => route.fulfill({ json: readyModel }));
  await page.route("**/api/v1/tutor/chat", route => route.fulfill({ json: tutorAnswer }));
}
