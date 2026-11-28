import { courseKey, integer, object, text, validCourse, validMarket, validSyllabus, roadmapPayload,
  type RoadmapCourse, type Offering, type Syllabus } from "./types/syllabus";

export const LEARNING_KEY = "arizon.learning.v2";
const originalKey = "arizon.learning.v1";
export const videoIdValid = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id);
export type VideoSelection = { videoId: string; source: "manual" | "youtube_api"; selectedAt: string };
export type LearningActivity = {
  date: string; kind: "topic_completed" | "checkpoint_submitted"; credit?: string;
};
export type LegacyEnrollment = { courseId: string; skill: string; status: "enrolled" | "in_progress" | "completed" };
export type Attempt = { answers: number[]; score: number; submittedAt: string };
export type Enrollment = Offering & {
  courseId: string; enrolledAt: string; lastStudiedAt: string;
  finishedAt?: string; completed: string[]; lastTopic: string | null; checkpoint: Attempt | null;
};
export type Claim = { course: RoadmapCourse; claimedAt: string };
export type LearningRecord = {
  version: 2; lessonVideos: Record<string, VideoSelection>; activity: LearningActivity[]; enrollments: (Enrollment | LegacyEnrollment)[];
  syllabi: Record<string, Syllabus>; claims: Record<string, Claim>;
};
const empty = (): LearningRecord => ({ version: 2, lessonVideos: {}, activity: [], enrollments: [], syllabi: {}, claims: {} });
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
  if (!object(v) || !text(v.courseId, 4096)) return null;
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
  return { courseId: v.courseId, course: v.course, market: v.course.origin === "roadmap" && validMarket(v.market) ? v.market : undefined,
    finishedAt: v.course.origin === "custom" && timestamp(v.finishedAt) ? v.finishedAt : undefined,
    enrolledAt: v.enrolledAt, lastStudiedAt: timestamp(v.lastStudiedAt) ? v.lastStudiedAt : v.enrolledAt,
    completed: Array.isArray(v.completed) ? [...new Set(v.completed.filter((id): id is string => text(id, 48)))] : [],
    lastTopic: text(v.lastTopic, 48) ? v.lastTopic : null, checkpoint };
}

function decode(raw: string, legacy = false): LearningRecord {
  const v: unknown = JSON.parse(raw);
  if (!object(v) || v.version !== (legacy ? 1 : 2)) throw new Error("Unrecognized learning storage");
  if (!legacy && (!Array.isArray(v.enrollments) || !Array.isArray(v.activity) || !object(v.syllabi)
    || !object(v.claims) || !object(v.lessonVideos))) throw new Error("Incomplete learning storage");
  const record = empty();
  const keyMap = new Map<string, string>();
  function adapt(raw: unknown, key: string) {
    if (!legacy) return raw;
    const item = roadmapPayload(raw);
    if (!item || !validCourse(item.course) || item.course.origin !== "roadmap") return null;
    const c = item.course;
    if (JSON.stringify([1, c.skill_key, c.target_role_family, c.target_seniority]) !== key) return null;
    keyMap.set(key, courseKey(c));
    return item;
  }
  if (object(v.syllabi)) for (const [key, s] of Object.entries(v.syllabi)) {
    const item = adapt(s, key);
    const id = keyMap.get(key) ?? key;
    if (validSyllabus(item, id)) record.syllabi[id] = item;
  }
  if (object(v.claims)) for (const [key, c] of Object.entries(v.claims)) {
    const item = adapt(c, key);
    const id = keyMap.get(key) ?? key;
    if (object(item) && validCourse(item.course) && item.course.origin === "roadmap" && id === courseKey(item.course) && timestamp(item.claimedAt))
      record.claims[id] = { course: item.course, claimedAt: item.claimedAt };
  }
  const entries = new Map<string, Enrollment | LegacyEnrollment>();
  if (Array.isArray(v.enrollments)) for (const row of v.enrollments) {
    let value = row;
    if (legacy && object(row) && typeof row.courseId === "string" && "course" in row) {
      const item = adapt(row, row.courseId);
      value = object(item) ? { ...item, courseId: keyMap.get(row.courseId) } : null;
    }
    const entry = parseEnrollment(value, record.syllabi);
    if (entry) entries.set(entry.courseId, entry);
  }
  record.enrollments = [...entries.values()];
  record.activity = Array.isArray(v.activity) ? v.activity.filter(validActivity) : [];
  if (legacy) for (const event of record.activity) {
    if (!event.credit) continue;
    try {
      const parts = JSON.parse(event.credit);
      if (Array.isArray(parts) && parts.length === 3 && keyMap.has(parts[0])) {
        event.credit = JSON.stringify([keyMap.get(parts[0]), parts[1], parts[2]]);
      }
    } catch { /* Unkeyed historical activity still counts on its original date. */ }
  }
  if (!legacy && object(v.lessonVideos)) for (const [key, selection] of Object.entries(v.lessonVideos)) {
    if (!object(selection) || !videoIdValid(selection.videoId) || !timestamp(selection.selectedAt)
      || (selection.source !== "manual" && selection.source !== "youtube_api")) continue;
    try {
      const pair = JSON.parse(key);
      if (Array.isArray(pair) && pair.length === 2 && record.syllabi[pair[0]]?.topics.some(t => t.id === pair[1]))
        record.lessonVideos[key] = { videoId: selection.videoId, source: selection.source, selectedAt: selection.selectedAt };
    } catch { /* Ignore an invalid selection independently of course progress. */ }
  }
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
  private initialized: Promise<void> = Promise.resolve();
  constructor() {
    let record = empty();
    try {
      const current = localStorage.getItem(LEARNING_KEY);
      let futureVersion = false;
      if (current !== null) {
        try { this.snapshot = { record: decode(current), temporary: false }; return; }
        catch {
          try { futureVersion = JSON.parse(current)?.version > 2; }
          catch { /* A malformed v2 may be recovered from the v1 snapshot. */ }
        }
      }
      const old = localStorage.getItem(originalKey);
      if (old === null && current !== null) throw new Error("Unrecoverable storage");
      if (old !== null) record = decode(old, true);
      this.snapshot = { record, temporary: futureVersion };
      if (futureVersion) return;
      this.initialized = withOriginLock(LEARNING_KEY, () => {
        // A second tab may have migrated and studied while this tab waited.
        const latest = localStorage.getItem(LEARNING_KEY);
        if (latest !== current && latest !== null) {
          this.publish(decode(latest), false);
          return;
        }
        const candidate = JSON.stringify(record);
        decode(candidate);
        localStorage.setItem(LEARNING_KEY, candidate);
        const stored = localStorage.getItem(LEARNING_KEY);
        if (stored !== candidate) throw new Error("Migration could not be confirmed");
        this.publish(decode(stored), false);
      }).catch(() => this.publish(record, true));
    } catch { this.snapshot = { record, temporary: true }; }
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
    try { this.publish(decode(localStorage.getItem(LEARNING_KEY) ?? ""), false); }
    catch { this.publish(this.snapshot.record, true); }
  }
  // Re-read under an origin-wide lock so simultaneous activity in two tabs can be merged.
  // After a storage failure keep the session copy and leave the original storage intact.
  async change(edit: (record: LearningRecord) => void) {
    await this.initialized;
    const apply = () => {
      let { record, temporary } = this.snapshot;
      if (!temporary) {
        try { record = decode(localStorage.getItem(LEARNING_KEY) ?? ""); }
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
