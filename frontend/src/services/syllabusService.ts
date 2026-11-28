import { API_BASE_URL } from "./analysisService";
import { courseKey, roadmapPayload, validSyllabus, type Course, type Syllabus } from "../types/syllabus";

export class SyllabusRequestError extends Error {}

export async function fetchSyllabus(course: Course, signal: AbortSignal): Promise<Syllabus> {
  const custom = course.origin === "custom";
  const body = custom ? { subject: course.subject, learning_level: course.learning_level, learning_goal: course.learning_goal }
    : { skill_name: course.skill_name, target_role_family: course.target_role_family, target_seniority: course.target_seniority };
  const response = await fetch(`${API_BASE_URL}/api/v1/learning/${custom ? "custom-syllabus" : "syllabus"}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const code = (await response.json().catch(() => null))?.detail?.code;
    if (code === "insufficient_evidence") throw new SyllabusRequestError("There is insufficient job evidence for this skill and target.");
    if (code === "invalid_syllabus") throw new SyllabusRequestError("The generated syllabus failed validation. You can retry.");
    if (code === "unknown_skill") throw new SyllabusRequestError("This skill is unavailable in the catalog.");
    throw new SyllabusRequestError("Arizon couldn’t generate this syllabus. You can retry.");
  }
  const raw: unknown = await response.json().catch(() => null);
  const payload = custom ? raw : roadmapPayload(raw);
  if (!validSyllabus(payload, courseKey(course))) throw new SyllabusRequestError("The syllabus did not pass validation. You can retry.");
  return payload;
}
