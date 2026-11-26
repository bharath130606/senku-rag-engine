// Activity dates are learner-local calendar dates, so travel and DST never shift a recorded day.
export const LEARNING_KEY = "arizon.learning.v1";

export type LearningActivity = {
  date: string;
  kind: "topic_completed" | "checkpoint_submitted";
};

export type Enrollment = {
  courseId: string;
  skill: string;
  status: "enrolled" | "in_progress" | "completed";
};

export type LearningRecord = {
  version: 1;
  activity: LearningActivity[];
  enrollments: Enrollment[];
};

const empty: LearningRecord = { version: 1, activity: [], enrollments: [] };
const dayMs = 86_400_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validActivity(value: unknown): value is LearningActivity {
  if (!isObject(value) || (value.kind !== "topic_completed" && value.kind !== "checkpoint_submitted")) return false;
  if (typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return false;
  const timestamp = Date.parse(value.date + "T00:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value.date;
}

function validEnrollment(value: unknown): value is Enrollment {
  return isObject(value) &&
    typeof value.courseId === "string" && value.courseId.trim().length > 0 &&
    typeof value.skill === "string" && value.skill.trim().length > 0 &&
    (value.status === "enrolled" || value.status === "in_progress" || value.status === "completed");
}

export function readLearningSnapshot(): string | null {
  try {
    return localStorage.getItem(LEARNING_KEY);
  } catch {
    return null;
  }
}

export function subscribeToLearningRecord(onChange: () => void) {
  function handleStorage(event: StorageEvent) {
    if (event.key === LEARNING_KEY || event.key === null) onChange();
  }
  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

export function parseLearningRecord(raw: string | null): LearningRecord {
  if (!raw) return empty;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isObject(value) || value.version !== 1) return empty;
    const courses = new Map<string, Enrollment>();
    if (Array.isArray(value.enrollments)) {
      for (const item of value.enrollments) {
        if (validEnrollment(item)) courses.set(item.courseId, item);
      }
    }
    return {
      version: 1,
      activity: Array.isArray(value.activity) ? value.activity.filter(validActivity) : [],
      enrollments: Array.from(courses.values()),
    };
  } catch {
    return empty;
  }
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
