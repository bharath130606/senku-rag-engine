import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  askTutor, canUseLocalTutor, fetchTutorStatus, MAX_QUESTION, recentHistory, TutorRequestError,
  validQuestion, type StatusState, type TutorContext, type TutorStatus,
} from "../services/tutorService";
import { tutorKey, useTutor } from "../useTutor";
import { FeatureArt } from "./FeatureArt";
import { TutorAnswer } from "./TutorAnswer";
import "../tutor.css";

const CHAT_WAIT_MS = 190_000;
const STATUS_WAIT_MS = 8_000;
const quickPrompts = [
  "Define this topic in one sentence.",
  "Explain this topic in one short paragraph.",
  "Give one brief practical example in 3–4 lines.",
  "List 3 common mistakes in one short line each.",
];
const statusCopy: Record<StatusState, string> = {
  ready: "Model installed · Ready",
  offline: "Ollama offline",
  model_missing: "Model missing",
  busy: "Tutor busy",
  unavailable: "Status unavailable",
};

type Attempt =
  | { kind: "pending"; question: string; started: number }
  | { kind: "failed"; question: string; message: string; elapsed: number }
  | { kind: "stopped"; question: string };

function Pending({ started }: { started: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const update = () => setSeconds(Math.floor((performance.now() - started) / 1000));
    update();
    const interval = window.setInterval(update, 250);
    return () => window.clearInterval(interval);
  }, [started]);
  return <div className="tutor-pending">
    <strong role="status">Waiting for the local model</strong>
    <span role="timer" aria-label="Tutor elapsed time">{seconds}s elapsed</span>
    {seconds >= 20 && <p role="status">Local inference can take longer when the model is loading or generating a detailed explanation.</p>}
  </div>;
}

function AnswerCopy({ answer }: { answer: string }) {
  const [result, setResult] = useState("");
  return <>
    <button type="button" className="text-link" onClick={async () => {
      try {
        await navigator.clipboard.writeText(answer);
        setResult("Answer copied.");
      } catch {
        setResult("Could not copy. You can select and copy the answer.");
      }
    }}>Copy answer</button>
    <span className="tutor-copy-feedback" role="status">{result}</span>
  </>;
}

function TutorConversation({ context, identity }: { context?: TutorContext; identity: string }) {
  const { conversations, add, clear } = useTutor();
  const turns = conversations.get(identity) ?? [];
  const heading = useId();
  const input = useId();
  const help = useId();
  const [draft, setDraft] = useState("");
  const [attempt, setAttempt] = useState<Attempt>();
  const [availability, setAvailability] = useState<TutorStatus>();
  const [checking, setChecking] = useState(false);
  const [waitForReady, setWaitForReady] = useState(false);
  const chat = useRef<AbortController | null>(null);
  const check = useRef<AbortController | null>(null);
  const transcript = useRef<HTMLOListElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const local = canUseLocalTutor();
  const pending = attempt?.kind === "pending";
  const stopped = attempt?.kind === "stopped";
  const awaitingAvailability = waitForReady && availability?.status !== "ready";

  useLayoutEffect(() => () => {
    chat.current?.abort();
    check.current?.abort();
    chat.current = null;
    check.current = null;
  }, []);
  useLayoutEffect(() => {
    const list = transcript.current;
    if (list && follow.current) list.scrollTop = list.scrollHeight;
  }, [turns, attempt]);

  async function refresh() {
    if (check.current) return;
    const controller = new AbortController();
    check.current = controller;
    setChecking(true);
    const timer = window.setTimeout(() => controller.abort(), STATUS_WAIT_MS);
    const cancelTimer = () => window.clearTimeout(timer);
    controller.signal.addEventListener("abort", cancelTimer, { once: true });
    try {
      const status = await fetchTutorStatus(controller.signal);
      if (check.current === controller && !controller.signal.aborted) {
        setAvailability(status);
        if (status.status === "ready") setWaitForReady(false);
      }
    } catch {
      if (check.current === controller) setAvailability({ status: "unavailable", busy: false, digestMismatch: false });
    } finally {
      cancelTimer();
      if (check.current === controller) {
        check.current = null;
        setChecking(false);
      }
    }
  }

  async function submit(raw: string) {
    const question = raw.trim();
    if (!local || chat.current || awaitingAvailability || !validQuestion(question)) return;
    const controller = new AbortController();
    const started = performance.now();
    chat.current = controller;
    check.current?.abort();
    check.current = null;
    setChecking(false);
    setDraft("");
    setAttempt({ kind: "pending", question, started });
    const timer = window.setTimeout(() => controller.abort(), CHAT_WAIT_MS);
    const cancelTimer = () => window.clearTimeout(timer);
    controller.signal.addEventListener("abort", cancelTimer, { once: true });
    const history = recentHistory(turns);
    try {
      const answer = await askTutor(context ? { mode: "course", context, question, history }
        : { mode: "general", question, history }, controller.signal);
      if (chat.current !== controller || controller.signal.aborted) return;
      add(identity, { ...answer, question, elapsed: (performance.now() - started) / 1000 });
      setAvailability({ status: "ready", busy: false, digestMismatch: false });
      setAttempt(undefined);
    } catch (error) {
      if (chat.current !== controller) return;
      const failure = controller.signal.aborted ? new TutorRequestError("INFERENCE_TIMEOUT") : error;
      const safe = failure instanceof TutorRequestError ? failure : new TutorRequestError("INVALID_MODEL_RESPONSE");
      const states: Partial<Record<TutorRequestError["code"], StatusState>> = {
        TUTOR_BUSY: "busy", OLLAMA_OFFLINE: "offline", MODEL_NOT_INSTALLED: "model_missing",
        OLLAMA_UNAVAILABLE: "unavailable", LOCAL_MODEL_MISMATCH: "unavailable", BACKEND_UNREACHABLE: "unavailable",
      };
      const status = states[safe.code];
      if (status) setAvailability({ status, busy: status === "busy", digestMismatch: safe.code === "LOCAL_MODEL_MISMATCH" });
      setAttempt({ kind: "failed", question, message: safe.message, elapsed: (performance.now() - started) / 1000 });
    } finally {
      cancelTimer();
      if (chat.current === controller) chat.current = null;
    }
  }

  function stopWaiting() {
    const controller = chat.current;
    if (!controller || attempt?.kind !== "pending") return;
    chat.current = null;
    controller.abort();
    check.current?.abort();
    check.current = null;
    setChecking(false);
    setAvailability(undefined);
    setWaitForReady(true);
    setAttempt({ kind: "stopped", question: attempt.question });
  }

  const status = !local ? "Local setup required" : checking ? "Checking local availability…" :
    availability?.digestMismatch ? "Model identity differs" : availability ? statusCopy[availability.status] : "Availability unchecked";
  const StatusHeading = context ? "h2" : "h1";
  const length = [...draft.trim()].length;
  const welcome = !turns.length && !attempt;
  return <section className={context ? "lesson-card tutor-panel" : "tutor-panel tutor-standalone"} aria-labelledby={heading} data-welcome={welcome}>
    <header className="tutor-header">
      {context && <span className="companion-mark" aria-hidden="true"><FeatureArt kind="tutor" /></span>}
      <StatusHeading id={heading}>Arizon AI Tutor</StatusHeading>
    </header>
    <div className="tutor-availability">
      <div className="model-identity"><span className="eyebrow">Local model</span>
        <p>{local ? "Qwen 2.5 7B · Local Ollama" : "Qwen 2.5 7B · Ollama"}</p></div>
      <span className={`tutor-status tutor-status-${availability?.status ?? "unchecked"}`} role="status">{status}</span>
      <button type="button" className="text-link" disabled={checking || !local || pending} onClick={() => void refresh()}>Refresh status</button>
    </div>
    {!local && <p role="alert">Open the frontend and its tutor backend on this computer to start tutoring.</p>}
    {context && <p className="tutor-context"><strong>{context.course_title}</strong> <span aria-hidden="true">›</span> {context.topic_title}</p>}
    <div className="tutor-chat">
      {welcome && (context ? <div className="tutor-empty">
        <h3>Study this topic with your tutor</h3><p>Ask about this lesson or choose a prompt below.</p>
      </div> : <div className="neural-welcome feature-surface">
        <FeatureArt kind="tutor" />
        <div><h2 className="display-heading"><span>Understand more.</span>{" "}<span>Think further.</span></h2>
          <p className="banner-description">Ask a study question, then follow up at your own pace.</p></div>
      </div>)}
      {(turns.length > 0 || attempt) && <ol className="tutor-transcript" aria-label="Tutor conversation" tabIndex={0} ref={transcript}
        onScroll={event => {
          const list = event.currentTarget;
          follow.current = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
        }}>
        {turns.map((turn, i) => <li className="tutor-turn" key={i}>
          <div className="tutor-user"><strong>You</strong><p>{turn.question}</p></div>
          <div className="tutor-reply"><strong>Tutor</strong><TutorAnswer text={turn.answer} />
            {turn.truncated && <p className="tutor-truncated">This answer reached the output limit and may be incomplete.</p>}
            <div className="tutor-answer-actions"><span>{turn.elapsed.toFixed(1)}s elapsed</span><AnswerCopy answer={turn.answer} /></div>
          </div>
        </li>)}
        {attempt && <li className="tutor-turn"><div className="tutor-user"><strong>You</strong><p>{attempt.question}</p></div></li>}
      </ol>}
      {turns.length > 0 && !attempt && <span className="sr-only" role="status">Tutor answer ready.</span>}
      {attempt?.kind === "pending" && <Pending started={attempt.started} />}
      {attempt?.kind === "failed" && <p className="tutor-error" role="alert">{attempt.message} · {attempt.elapsed.toFixed(1)}s elapsed</p>}
      {(stopped || awaitingAvailability) && <p className="tutor-notice" role="status">
        {awaitingAvailability ? "Stopped waiting. Ollama may still be working. Refresh status before sending again."
          : "Stopped waiting. You can retry or ask another question."}
      </p>}
    </div>
    {context && <div className="tutor-prompts" role="group" aria-label="Topic quick prompts">
      {quickPrompts.map(prompt => <button className="secondary" key={prompt} type="button"
        disabled={!local || pending || awaitingAvailability} onClick={() => {
          setDraft(prompt);
          composer.current?.focus();
        }}>{prompt}</button>)}
    </div>}
    <form className="tutor-form" onSubmit={e => { e.preventDefault(); void submit(draft); }}>
      <div className="composer-label"><label htmlFor={input}>Your question</label>
        <span aria-hidden="true" className={length > MAX_QUESTION ? "over-limit" : undefined}>{length.toLocaleString()} / {MAX_QUESTION.toLocaleString()}</span></div>
      <textarea ref={composer} id={input} value={draft} rows={3} maxLength={MAX_QUESTION * 2} aria-describedby={help}
        placeholder={context ? "Ask about this topic…" : "Ask a study question…"} disabled={!local}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit(draft);
          }
        }} />
      <div className="tutor-form-footer">
        <p id={help}>Enter to send · Shift+Enter for a new line. Chats reset when you reload.
          {length > MAX_QUESTION && <strong> Shorten your question to 1,500 characters.</strong>}</p>
        <div className="tutor-controls">
          <button className="text-link clear-conversation" type="button" disabled={pending || (!turns.length && !attempt)} onClick={() => {
            clear(identity);
            setAttempt(undefined);
            setDraft("");
            follow.current = true;
          }}>Clear conversation</button>
          {pending && <button className="secondary" type="button" onClick={stopWaiting}>Stop waiting</button>}
          {(attempt?.kind === "failed" || stopped) && <button className="secondary" type="button"
            disabled={!local || awaitingAvailability} onClick={() => void submit(attempt.question)}>Retry</button>}
          <button className="study-button" type="submit" disabled={!local || pending || awaitingAvailability || !validQuestion(draft)}>Send</button>
        </div>
      </div>
    </form>
  </section>;
}

export function TutorPanel({ context }: { context?: TutorContext }) {
  const identity = tutorKey(context);
  return <TutorConversation key={identity} identity={identity} context={context} />;
}
