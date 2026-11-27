import { roleLabels } from "../components/roleLabels";
import type { RoleFamily, SeniorityLevel, RoadmapItemResponse, TargetRoleResponse } from "./analysis";

export type Course = { skill_key: string; skill_name: string; target_role_family: RoleFamily; target_seniority: SeniorityLevel };
export type Market = Pick<RoadmapItemResponse, "priority" | "job_demand" | "total_postings" | "demand_percentage">;
export type Offering = { course: Course; market?: Market };
export type Topic = { id: string; sequence: number; title: string; learning_objective: string; youtube_search_query: string; takeaways: string[]; evidence_ids: string[] };
export type Question = { id: string; question: string; options: string[]; correct_option_index: number; explanation: string };
export type Evidence = { evidence_id: string; job_link: string; chunk_index: number };
export type Syllabus = { schema_version: 1; course: Course; topics: Topic[]; checkpoint_quiz: Question[]; evidence: Evidence[] };

export const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
export const courseKey = (c: Course) => JSON.stringify([1, c.skill_key, c.target_role_family, c.target_seniority]);
export const cohort = (c: Course) => `${roleLabels[c.target_role_family]} · ${c.target_seniority}`;
export function offering(item: RoadmapItemResponse, target: TargetRoleResponse): Offering {
  const { priority, job_demand, total_postings, demand_percentage } = item;
  return {
    course: { skill_name: item.skill, skill_key: normalize(item.skill), target_role_family: target.family, target_seniority: target.seniority },
    market: { priority, job_demand, total_postings, demand_percentage },
  };
}

export const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const text = (v: unknown, max: number): v is string => typeof v === "string" && !!v.trim() && [...v].length <= max;
export const integer = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,48}$/.test(v);
const array = (v: unknown, min: number, max: number): v is unknown[] => Array.isArray(v) && v.length >= min && v.length <= max;
const keysAre = (v: Record<string, unknown>, ...keys: string[]) => Object.keys(v).every(k => keys.includes(k));
const unique = (values: string[]) => new Set(values).size === values.length;

export function validCourse(v: unknown): v is Course {
  return object(v) && keysAre(v, "skill_name", "skill_key", "target_role_family", "target_seniority") && text(v.skill_name, 120) && normalize(v.skill_name) === v.skill_key
    && typeof v.target_role_family === "string" && Object.hasOwn(roleLabels, v.target_role_family)
    && (v.target_seniority === "Associate" || v.target_seniority === "Mid senior");
}
export function validMarket(v: unknown): v is Market {
  return object(v) && (v.priority === "P1" || v.priority === "P2") && integer(v.total_postings, 0, Number.MAX_SAFE_INTEGER)
    && integer(v.job_demand, 0, v.total_postings) && typeof v.demand_percentage === "number" && v.demand_percentage >= 0 && v.demand_percentage <= 100;
}
function validTopic(v: unknown): v is Topic {
  return object(v) && keysAre(v, "id", "sequence", "title", "learning_objective", "youtube_search_query", "takeaways", "evidence_ids")
    && id(v.id) && integer(v.sequence, 1, 15) && text(v.title, 160)
    && text(v.learning_objective, 700) && text(v.youtube_search_query, 240)
    && !/(?:[a-z][a-z0-9+.-]*:\/\/|\bwww\.)/i.test(v.youtube_search_query)
    && array(v.takeaways, 2, 3) && v.takeaways.every(s => text(s, 700))
    && array(v.evidence_ids, 0, 5) && v.evidence_ids.every(id);
}
function validQuestion(v: unknown): v is Question {
  return object(v) && keysAre(v, "id", "question", "options", "correct_option_index", "explanation")
    && id(v.id) && text(v.question, 700) && text(v.explanation, 700)
    && array(v.options, 4, 4) && v.options.every(s => text(s, 240))
    && unique(v.options.map(normalize)) && integer(v.correct_option_index, 0, 3);
}
function validEvidence(v: unknown): v is Evidence {
  return object(v) && keysAre(v, "evidence_id", "job_link", "chunk_index") && id(v.evidence_id) && text(v.job_link, 2048) && integer(v.chunk_index, 0, Number.MAX_SAFE_INTEGER);
}
export function validSyllabus(v: unknown, key: string): v is Syllabus {
  if (!object(v) || !keysAre(v, "schema_version", "course", "topics", "checkpoint_quiz", "evidence") || v.schema_version !== 1 || !validCourse(v.course) || courseKey(v.course) !== key) return false;
  const { topics, checkpoint_quiz: quiz, evidence } = v;
  if (!array(topics, 10, 15) || !topics.every(validTopic) || !array(quiz, 3, 3) || !quiz.every(validQuestion)
    || !array(evidence, 1, 5) || !evidence.every(validEvidence)) return false;
  const sources = new Set(evidence.map(e => e.evidence_id));
  const refs = topics.flatMap(t => t.evidence_ids);
  return topics.every((t, i) => t.sequence === i + 1) && unique(topics.map(t => t.id))
    && unique(topics.map(t => normalize(t.title))) && unique(quiz.map(q => q.id))
    && sources.size === evidence.length && refs.length > 0 && refs.every(ref => sources.has(ref));
}
