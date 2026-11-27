import { courseKey, integer, object, text, validCourse, validMarket, validSyllabus,
  type Course, type Offering, type Syllabus } from "./types/syllabus";

export const LEARNING_KEY = "arizon.learning.v1";
export type LearningActivity = {
  date: string; kind: "topic_completed" | "checkpoint_submitted"; credit?: string;
};
export type LegacyEnrollment = { courseId: string; skill: string; status: "enrolled" | "in_progress" | "completed" };
export type Attempt = { answers: number[]; score: number; submittedAt: string };
export type Enrollment = Offering & {
  courseId: string; enrolledAt: string; lastStudiedAt: string;
  completed: string[]; lastTopic: string | null; checkpoint: Attempt | null;
};
export type Claim = { course: Course; claimedAt: string };
export type LearningRecord = {
  version: 1; activity: LearningActivity[]; enrollments: (Enrollment | LegacyEnrollment)[];
  syllabi: Record<string, Syllabus>; claims: Record<string, Claim>;
};
const empty = (): LearningRecord => ({ version: 1, activity: [], enrollments: [], syllabi: {}, claims: {} });
const dayMs = 86_400_000;
export const isEnrollment = (e: Enrollment | LegacyEnrollment): e is Enrollment => "course" in e;
export const enrollmentFor = (r: LearningRecord, key: string) => r.enrollments.filter(isEnrollment).find(e => e.courseId === key);

export function completedTopics(e: Enrollment, syllabus?: Syllabus) {
  return syllabus?.topics.filter(t => e.completed.includes(t.id)).length ?? 0;
}
export function nextTopic(e: Enrollment, syllabus: Syllabus) {
  return syllabus.topics.find(t => t.id === e.lastTopic && !e.completed.includes(t.id))
    ?? syllabus.topics.find(t => !e.completed.includes(t.id)) ?? syllabus.topics[0];
}
const timestamp = (v: unknown): v is string => text(v, 40) && Number.isFinite(Date.parse(v));
function validActivity(v: unknown): v is LearningActivity {
  if (!object(v) || (v.kind !== "topic_completed" && v.kind !== "checkpoint_submitted")) return false;
  if (typeof v.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return false;
  const time = Date.parse(v.date + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === v.date;
}
function parseEnrollment(v: unknown, syllabi: Record<string, Syllabus>): Enrollment | LegacyEnrollment | null {
  if (!object(v) || !text(v.courseId, 1024)) return null;
  if (!validCourse(v.course)) {
    if (!("course" in v) && text(v.skill, 120) && (v.status === "enrolled" || v.status === "in_progress" || v.status === "completed"))
      return { courseId: v.courseId, skill: v.skill, status: v.status };
    return null;
  }
  if (courseKey(v.course) !== v.courseId || !timestamp(v.enrolledAt)) return null;
  const quiz = v.checkpoint;
  const syllabus = syllabi[v.courseId];
  const checkpoint = syllabus && object(quiz) && Array.isArray(quiz.answers) && quiz.answers.length === 3
    && quiz.answers.every(a => integer(a, 0, 3)) && timestamp(quiz.submittedAt)
    ? { answers: quiz.answers, submittedAt: quiz.submittedAt,
        score: quiz.answers.filter((a, i) => a === syllabus.checkpoint_quiz[i].correct_option_index).length } : null;
  return { courseId: v.courseId, course: v.course, market: validMarket(v.market) ? v.market : undefined,
    enrolledAt: v.enrolledAt, lastStudiedAt: timestamp(v.lastStudiedAt) ? v.lastStudiedAt : v.enrolledAt,
    completed: Array.isArray(v.completed) ? [...new Set(v.completed.filter((id): id is string => text(id, 48)))] : [],
    lastTopic: text(v.lastTopic, 48) ? v.lastTopic : null, checkpoint };
}

function decode(raw: string | null): LearningRecord {
  if (raw === null) return empty();
  const v: unknown = JSON.parse(raw);
  if (!object(v) || v.version !== 1) throw new Error("Unrecognized learning storage");
  const record = empty();
  if (object(v.syllabi)) for (const [key, s] of Object.entries(v.syllabi)) {
    if (validSyllabus(s, key)) record.syllabi[key] = s;
  }
  if (object(v.claims)) for (const [key, c] of Object.entries(v.claims)) {
    if (object(c) && validCourse(c.course) && key === courseKey(c.course) && timestamp(c.claimedAt))
      record.claims[key] = { course: c.course, claimedAt: c.claimedAt };
  }
  const entries = new Map<string, Enrollment | LegacyEnrollment>();
  if (Array.isArray(v.enrollments)) for (const row of v.enrollments) {
    const entry = parseEnrollment(row, record.syllabi);
    if (entry) entries.set(entry.courseId, entry);
  }
  record.enrollments = [...entries.values()];
  record.activity = Array.isArray(v.activity) ? v.activity.filter(validActivity) : [];
  return record;
}

// Browsers without Web Locks still support a session-local synchronous mutation.
export async function withOriginLock(name: string, work: () => void | Promise<void>, signal?: AbortSignal) {
  if (!navigator.locks) return work();
  let entered = false;
  try {
    await navigator.locks.request(name, { signal }, () => { entered = true; return work(); });
  } catch (error) {
    if (entered || signal?.aborted || !(error instanceof DOMException) || error.name !== "SecurityError") throw error;
    await work();
  }
}

type Snapshot = { record: LearningRecord; temporary: boolean };
export class LearningStore {
  private listeners = new Set<() => void>();
  private snapshot: Snapshot;
  constructor() {
    try { this.snapshot = { record: decode(localStorage.getItem(LEARNING_KEY)), temporary: false }; }
    catch { this.snapshot = { record: empty(), temporary: true }; }
  }
  get = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private publish(record: LearningRecord, temporary: boolean) {
    this.snapshot = { record, temporary };
    for (const listener of this.listeners) listener();
  }
  sync = (event: StorageEvent) => {
    if (event.key === LEARNING_KEY || event.key === null) this.refresh();
  };
  refresh() {
    if (this.snapshot.temporary) return;
    try { this.publish(decode(localStorage.getItem(LEARNING_KEY)), false); }
    catch { this.publish(this.snapshot.record, true); }
  }
  // Re-read under an origin-wide lock so simultaneous activity in two tabs can be merged.
  // After a storage failure keep the session copy and leave the original storage intact.
  async change(edit: (record: LearningRecord) => void) {
    const apply = () => {
      let { record, temporary } = this.snapshot;
      if (!temporary) {
        try { record = decode(localStorage.getItem(LEARNING_KEY)); }
        catch { temporary = true; }
      }
      if (temporary) record = structuredClone(record);
      edit(record);
      if (!temporary) {
        try { localStorage.setItem(LEARNING_KEY, JSON.stringify(record)); }
        catch { temporary = true; }
      }
      this.publish(record, temporary);
    };
    await withOriginLock(LEARNING_KEY, apply);
  }
}

export function enroll(record: LearningRecord, offer: Offering) {
  const key = courseKey(offer.course);
  const existing = enrollmentFor(record, key);
  if (existing) return existing;
  const now = new Date().toISOString();
  const entry: Enrollment = { ...offer, courseId: key, enrolledAt: now, lastStudiedAt: now,
    lastTopic: null, completed: [], checkpoint: null };
  record.enrollments.push(entry);
  return entry;
}

export function credit(record: LearningRecord, key: string, kind: LearningActivity["kind"], topic?: string) {
  const now = new Date();
  const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  const id = JSON.stringify([key, kind, kind === "topic_completed" ? topic : date]);
  if (!record.activity.some(a => a.credit === id)) record.activity.push({ date, kind, credit: id });
}

export function activitySummary(activity: LearningActivity[], now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / dayMs;
  const activeDays = new Set(
    activity.map((event) => Date.parse(event.date + "T00:00:00Z") / dayMs).filter((day) => day <= today),
  );
  const sorted = Array.from(activeDays).sort((a, b) => a - b);
  let run = 0;
  let longest = 0;
  let previous: number | undefined;
  for (const day of sorted) {
    run = previous === day - 1 ? run + 1 : 1;
    longest = Math.max(run, longest);
    previous = day;
  }
  // A streak through yesterday can still be continued today.
  const current = previous !== undefined && previous >= today - 1 ? run : 0;
  const calendar = Array.from({ length: 56 }, (_, index) => {
    const day = today - 55 + index;
    return { date: new Date(day * dayMs).toISOString().slice(0, 10), active: activeDays.has(day) };
  });
  return { current, longest, calendar };
}
