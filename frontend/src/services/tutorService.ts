import { API_BASE_URL } from "./analysisService";
import { integer, object, text } from "../types/syllabus";

export const MAX_QUESTION = 1500;
const MODEL = "qwen2.5:7b";
export type TutorContext = {
  course_id: string;
  course_title: string;
  course_origin: "roadmap" | "custom";
  topic_id: string;
  topic_title: string;
  learning_objective: string;
  takeaways: string[];
};
export type TutorMessage = { role: "user" | "assistant"; content: string };
export type TutorRequest = {
  question: string;
  history: TutorMessage[];
} & ({ mode: "general" } | { mode: "course"; context: TutorContext });

const statusStates = ["ready", "offline", "model_missing", "busy", "unavailable"] as const;
export type StatusState = (typeof statusStates)[number];
export type TutorStatus = {
  status: StatusState;
  busy: boolean;
  digestMismatch: boolean;
};
type TutorAnswer = { answer: string; truncated: boolean };

const errors = {
  LOCAL_TUTOR_REQUIRED: "Open Arizon and its tutor backend on this computer.",
  INVALID_REQUEST: "Check your topic and try a shorter question of up to 1,500 characters.",
  OLLAMA_OFFLINE: "Local Ollama is offline. Check that it is running and retry.",
  MODEL_NOT_INSTALLED: "The required Qwen 2.5 7B model is missing from local Ollama.",
  TUTOR_BUSY: "The local tutor is still working on a request. Try again when it is available.",
  INFERENCE_TIMEOUT: "The local tutor reached its time limit. Try again with a shorter question.",
  OLLAMA_UNAVAILABLE: "Local Ollama is unavailable. Check its status and retry.",
  INVALID_MODEL_RESPONSE: "The local tutor returned an unreadable or incomplete response. You can retry.",
  LOCAL_MODEL_MISMATCH: "Ollama reported a different model identity. Verify the installed model before retrying.",
  BACKEND_UNREACHABLE: "Could not reach the local Arizon backend. Check that it is running and retry.",
} as const;
type ErrorCode = keyof typeof errors;

export class TutorRequestError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(errors[code]);
    this.code = code;
  }
}

export function canUseLocalTutor() {
  try {
    const api = new URL(API_BASE_URL);
    const loopback = ["127.0.0.1", "localhost"];
    return loopback.includes(window.location.hostname) && loopback.includes(api.hostname)
      && api.protocol === "http:" && api.port !== "11434" && !api.username && !api.password
      && api.pathname === "/" && !api.search && !api.hash;
  } catch {
    return false;
  }
}

async function tutorFetch(path: "status" | "chat", signal: AbortSignal, payload?: TutorRequest): Promise<unknown> {
  if (!canUseLocalTutor()) throw new TutorRequestError("LOCAL_TUTOR_REQUIRED");
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/tutor/${path}`, {
      method: payload ? "POST" : "GET",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: payload ? { "Content-Type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      signal,
    });
  } catch {
    throw new TutorRequestError("BACKEND_UNREACHABLE");
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = object(data) && data.detail;
    const code = object(detail) && detail.code;
    throw new TutorRequestError(typeof code === "string" && Object.hasOwn(errors, code)
      ? code as ErrorCode : "OLLAMA_UNAVAILABLE");
  }
  if (!object(data) || data.provider !== "ollama" || data.model !== MODEL) {
    throw new TutorRequestError("INVALID_MODEL_RESPONSE");
  }
  return data;
}

export async function fetchTutorStatus(signal: AbortSignal): Promise<TutorStatus> {
  const data = await tutorFetch("status", signal);
  if (!object(data) || data.local_only !== true || typeof data.busy !== "boolean"
    || !statusStates.some(status => status === data.status)
    || ((data.status === "ready" || data.status === "busy") && data.model_installed !== true)
    || (data.status === "ready" && data.busy) || (data.status === "busy" && !data.busy)
    || (data.status === "model_missing" && data.model_installed !== false)) {
    throw new TutorRequestError("INVALID_MODEL_RESPONSE");
  }
  return { status: data.status as StatusState, busy: data.busy, digestMismatch: data.model_digest_mismatch === true };
}

export async function askTutor(payload: TutorRequest, signal: AbortSignal): Promise<TutorAnswer> {
  const data = await tutorFetch("chat", signal, payload);
  if (!object(data) || data.status !== "success" || !text(data.answer, 8192)
    || !text(data.request_id, 80) || typeof data.duration_ms !== "number"
    || !Number.isFinite(data.duration_ms) || data.duration_ms < 0
    || typeof data.truncated !== "boolean"
    || (data.finish_reason !== undefined && data.finish_reason !== "stop" && data.finish_reason !== "length")
    || (data.finish_reason === "length" && !data.truncated)) {
    throw new TutorRequestError("INVALID_MODEL_RESPONSE");
  }
  return { answer: data.answer, truncated: data.truncated };
}

export type TutorTurn = TutorAnswer & { question: string; elapsed: number };

export function recentHistory(turns: TutorTurn[]): TutorMessage[] {
  const history: TutorMessage[] = [];
  let size = 0;
  for (const turn of turns.slice(-3).reverse()) {
    // An incomplete answer is visible in the UI but does not become model history.
    if (turn.truncated) break;
    size += [...turn.question].length + [...turn.answer].length;
    if (size > 2000) break;
    history.unshift({ role: "user", content: turn.question }, { role: "assistant", content: turn.answer });
  }
  return history;
}

export function validQuestion(question: string) {
  return integer([...question.trim()].length, 1, MAX_QUESTION);
}
