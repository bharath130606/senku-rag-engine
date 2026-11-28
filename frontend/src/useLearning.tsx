import { flushSync } from "react-dom";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LearningStore, enroll, nextTopic, enrollmentFor, withOriginLock, LEARNING_KEY } from "./learningStorage";
import { fetchSyllabus, SyllabusRequestError } from "./services/syllabusService";
import { courseKey, type Offering } from "./types/syllabus";

import { setWorkspaceHash, workspaceHash } from "./learningRoute";

type Job = { started: number } | { error: string };
function useEngine() {
  const [store] = useState(() => new LearningStore());
  const { record, temporary } = useSyncExternalStore(store.subscribe, store.get);
  const opener = useRef<HTMLElement | null>(null);
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const requests = useRef(new Map<string, AbortController>());
  useEffect(() => {
    window.addEventListener("storage", store.sync);
    const pending = requests.current;
    return () => {
      window.removeEventListener("storage", store.sync);
      for (const controller of pending.values()) controller.abort();
      pending.clear();
    };
  }, [store]);

  async function generate(offer: Offering) {
    const key = courseKey(offer.course);
    if (store.get().record.syllabi[key] || requests.current.has(key)) return;
    const controller = new AbortController();
    requests.current.set(key, controller);
    setJobs(prev => ({ ...prev, [key]: { started: performance.now() } }));
    try {
      await withOriginLock(`${LEARNING_KEY}:syllabus:${key}`, async () => {
        store.refresh();
        if (store.get().record.syllabi[key] || controller.signal.aborted) return;
        const syllabus = await fetchSyllabus(offer.course, controller.signal);
        if (controller.signal.aborted) return;
        await store.change(r => {
          if (r.syllabi[key]) return;
          r.syllabi[key] = syllabus;
          // Old lesson IDs and answers cannot establish progress in a replacement curriculum.
          const e = enrollmentFor(r, key);
          if (e) { e.completed = []; e.lastTopic = null; e.checkpoint = null; }
        });
      }, controller.signal);
      if (controller.signal.aborted) return;
      setJobs(prev => { const next = { ...prev }; delete next[key]; return next; });
    } catch (error) {
      if (!controller.signal.aborted) setJobs(prev => ({ ...prev, [key]: {
        error: error instanceof TypeError ? "Check your connection and retry syllabus generation."
          : error instanceof SyllabusRequestError ? error.message : "The syllabus is unavailable. You can retry.",
      } }));
    } finally {
      if (requests.current.get(key) === controller) requests.current.delete(key);
    }
  }
  async function open(offer: Offering) {
    const key = courseKey(offer.course);
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    await store.change(r => { enroll(r, offer).lastStudiedAt = new Date().toISOString(); });
    const state = store.get().record;
    const syllabus = state.syllabi[key];
    const entry = enrollmentFor(state, key);
    const topic = entry && syllabus ? nextTopic(entry, syllabus).id : undefined;
    setWorkspaceHash(workspaceHash(key, topic));
    if (!jobs[key]) void generate(offer);
  }
  function close() {
    const from = history.state?.from || "#courses";
    history.pushState(null, "", from);
    flushSync(() => window.dispatchEvent(new Event("hashchange")));
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    else document.getElementById("dashboard")?.focus({ preventScroll: true });
  }
  return { store, record, temporary, jobs, open, close, generate };
}

const Context = createContext<ReturnType<typeof useEngine> | null>(null);
export function LearningProvider({ children }: { children: ReactNode }) {
  const engine = useEngine();
  return <Context.Provider value={engine}>{children}</Context.Provider>;
}
export function useLearning() {
  const engine = useContext(Context);
  if (!engine) throw new Error("Learning provider is required");
  return engine;
}
