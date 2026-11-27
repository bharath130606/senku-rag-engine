import { API_BASE_URL } from "./analysisService";
import { courseKey, validSyllabus, type Course, type Syllabus } from "../types/syllabus";

export class SyllabusRequestError extends Error {}

export async function fetchSyllabus(course: Course, signal: AbortSignal): Promise<Syllabus> {
  const { skill_name, target_role_family, target_seniority } = course;
  const response = await fetch(`${API_BASE_URL}/api/v1/learning/syllabus`, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({ skill_name, target_role_family, target_seniority }),
  });
  if (!response.ok) {
    const code = (await response.json().catch(() => null))?.detail?.code;
    if (code === "insufficient_evidence") throw new SyllabusRequestError("There is insufficient job evidence for this skill and target.");
    if (code === "invalid_syllabus") throw new SyllabusRequestError("The generated syllabus failed validation. You can retry.");
    if (code === "unknown_skill") throw new SyllabusRequestError("This skill is unavailable in the catalog.");
    throw new SyllabusRequestError("Arizon couldn’t generate this syllabus. You can retry.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!validSyllabus(payload, courseKey(course))) throw new SyllabusRequestError("The syllabus did not pass validation. You can retry.");
  return payload;
}
