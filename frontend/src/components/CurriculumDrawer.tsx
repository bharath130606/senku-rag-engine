import { startTransition, useOptimistic, useEffect, useLayoutEffect, useRef, useState } from "react";
import { completedTopics, credit, enrollmentFor, nextTopic, type Enrollment, type LearningRecord } from "../learningStorage";
import { cohort, courseKey, type Course, type Offering, type Syllabus } from "../types/syllabus";
import { useLearning } from "../useLearning";
import { RequestFeedback } from "./RequestFeedback";
import { Icon } from "./Icon";
import "../curriculum.css";

function Checkpoint({ syllabus, entry }: { syllabus: Syllabus; entry: Enrollment }) {
  const { store } = useLearning();
  const [retrying, setRetrying] = useState(false);
  const result = useRef<HTMLParagraphElement>(null);
  const section = useRef<HTMLElement>(null);
  const [choices, setChoices] = useState<(number | null)[]>([null, null, null]);
  const attempt = retrying ? null : entry.checkpoint;
  const answers = attempt?.answers ?? choices;
  const questions = syllabus.checkpoint_quiz;
  const score = attempt?.score;
  async function submit() {
    if (attempt || !choices.every((a): a is number => a !== null)) return;
    await store.change(r => {
      const current = enrollmentFor(r, entry.courseId);
      if (!current || !r.syllabi[entry.courseId]) return;
      current.checkpoint = {
        answers: choices,
        score: choices.filter((answer, i) => answer === r.syllabi[entry.courseId].checkpoint_quiz[i].correct_option_index).length,
        submittedAt: new Date().toISOString(),
      };
      current.lastStudiedAt = current.checkpoint.submittedAt;
      credit(r, entry.courseId, "checkpoint_submitted");
    });
    setRetrying(false);
    requestAnimationFrame(() => result.current?.focus());
  }
  return <section ref={section} className="checkpoint" aria-label="Mini checkpoint">
    <h3>Mini checkpoint</h3>
    <p>Answer all three questions to check your understanding.</p>
    {attempt && <p className="checkpoint-score" role="status" tabIndex={-1} ref={result}>Score {score} / 3</p>}
    {questions.map((q, i) => <fieldset className="quiz-question" key={q.id} disabled={!!attempt}>
      <legend>{i + 1}. {q.question}</legend>
      {q.options.map((option, j) => <label key={option}>
        <input type="radio" name={q.id} checked={answers[i] === j}
          onChange={() => setChoices(prev => prev.map((v, n) => n === i ? j : v))} />
        {option}
      </label>)}
      {attempt && <div className="quiz-feedback"><strong>{answers[i] === q.correct_option_index ? "Correct" : "Incorrect"}</strong>
        <p>Correct answer: {q.options[q.correct_option_index]}</p><p>{q.explanation}</p></div>}
    </fieldset>)}
    {attempt ? <button className="study-button" onClick={() => {
      setChoices([null, null, null]);
      setRetrying(true);
      requestAnimationFrame(() => section.current?.querySelector<HTMLInputElement>("input")?.focus());
    }}>Retry checkpoint</button>
      : <button className="study-button" disabled={choices.includes(null)} onClick={() => void submit()}>Submit checkpoint</button>}
  </section>;
}

function TopicList({ syllabus, entry }: { syllabus: Syllabus; entry: Enrollment }) {
  const { store } = useLearning();
  const [expanded, setExpanded] = useState<string | null>(() => nextTopic(entry, syllabus).id);
  const [checkedIds, showChecked] = useOptimistic(entry.completed,
    (ids, change: { id: string; checked: boolean }) => change.checked
      ? [...new Set([...ids, change.id])] : ids.filter(id => id !== change.id));
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const open = list.current?.querySelector('button[aria-expanded="true"]');
    if (open && open !== list.current?.querySelector("button")) open.scrollIntoView({ block: "nearest" });
  }, []);
  function edit(fn: (current: Enrollment, record: LearningRecord) => void) {
    return store.change(r => {
      const current = enrollmentFor(r, entry.courseId);
      if (!current || !r.syllabi[entry.courseId]) return;
      current.lastStudiedAt = new Date().toISOString();
      fn(current, r);
    });
  }
  return <>
    <h3>Course curriculum</h3>
    <p className="curriculum-note">AI-generated learning guidance for your target role.</p>
    <ol className="study-topics" ref={list}>
      {syllabus.topics.map(t => {
        const done = checkedIds.includes(t.id);
        const active = expanded === t.id;
        return <li key={t.id}>
          <h4><button aria-expanded={active} aria-controls={`lesson-${t.id}`} className="lesson-toggle" onClick={() => {
            setExpanded(active ? null : t.id);
            if (!active) edit(e => { e.lastTopic = t.id; });
          }}>
            <span className={done ? "lesson-index done" : "lesson-index"} aria-hidden="true">{done ? "✓" : String(t.sequence).padStart(2, "0")}</span>
            <span>{t.title}{done && <span className="sr-only">, completed</span>}</span><Icon name="down" />
          </button></h4>
          <div id={`lesson-${t.id}`} className="lesson-detail" hidden={!active}>
            <p>{t.learning_objective}</p>
            <h5>Video lesson</h5>
            <a className="video-search" href={"https://www.youtube.com/results?search_query=" + encodeURIComponent(t.youtube_search_query)}
              target="_blank" rel="noopener noreferrer">Find a tutorial on YouTube <Icon name="arrow" /></a>
            <h5>Quick cheat sheet</h5><ul>{t.takeaways.map((s, i) => <li key={i}>{s}</li>)}</ul>
            {!!t.evidence_ids.length && <p className="lesson-citations">Market evidence · {t.evidence_ids.join(", ")}</p>}
            <label className="mark-topic"><input type="checkbox" aria-label={`Mark ${t.title} as completed`} checked={done}
              onChange={event => {
                const checked = event.target.checked;
                startTransition(async () => {
                  showChecked({ id: t.id, checked });
                  await edit((e, r) => {
                    if (checked && !e.completed.includes(t.id)) {
                      e.completed.push(t.id);
                      credit(r, e.courseId, "topic_completed", t.id);
                    } else if (!checked) {
                      e.completed = e.completed.filter(id => id !== t.id);
                    }
                    e.lastTopic = t.id;
                  });
                });
              }} /> Mark as completed</label>
          </div>
        </li>;
      })}
    </ol>
    <details className="study-evidence"><summary>Market evidence ({syllabus.evidence.length})</summary>
      <p>Job postings guided topic selection. The learning material is AI-generated and has not been independently verified.</p>
      {syllabus.evidence.map(e => <p key={e.evidence_id}><strong>{e.evidence_id}</strong> · {e.job_link} · Chunk {e.chunk_index}</p>)}
    </details>
    <div className="future-modules">{["Practice Lab", "Course Exam"].map(name => <p key={name}>{name}<span>Coming Soon</span></p>)}</div>
  </>;
}

export function CurriculumDrawer({ offer, analysisBusy, profileTarget, onClaim }: {
  offer: Offering; analysisBusy: boolean; profileTarget: string; onClaim: (course: Course) => void;
}) {
  const { record, jobs, close, generate, temporary } = useLearning();
  const key = courseKey(offer.course);
  const syllabus = record.syllabi[key];
  const entry = enrollmentFor(record, key);
  const job = jobs[key];
  const count = entry ? completedTopics(entry, syllabus) : 0;
  const claimed = !!record.claims[key];
  const complete = !!syllabus && count === syllabus.topics.length;
  const [tab, setTab] = useState<"curriculum" | "checkpoint">("curriculum");
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const modal = dialog.current!;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modal.showModal();
    return () => { modal.close(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  return <dialog className="study-drawer" aria-label={`${offer.course.skill_name} learning workspace`} ref={dialog}
    onCancel={e => { e.preventDefault(); close(); }}
    onKeyDown={e => {
      if (e.key !== "Tab") return;
      const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("button:enabled, input:enabled, a[href], summary"))
        .filter(el => el.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }}>
    <div className="study-frame">
      <header className="study-header">
        <div className="study-headline"><span className="study-kicker"><Icon name="evidence" /> Learning workspace</span>
          <button className="study-close" aria-label="Close curriculum" onClick={close}><Icon name="close" /></button></div>
        <h2>{offer.course.skill_name}</h2><p>{cohort(offer.course)}</p>
        {offer.market && <p>{offer.market.priority} priority · {offer.market.demand_percentage.toFixed(2)}% demand · {offer.market.job_demand} of {offer.market.total_postings} postings</p>}
        {syllabus ? <div className="study-progress"><span>{complete ? "Completed" : count ? "In progress" : "Ready to start"}</span>
          <strong>{count} / {syllabus.topics.length} topics</strong>
          <progress aria-label="Course progress" max={syllabus.topics.length} value={count} /></div>
          : <p className="study-enrollment">Enrolled · Syllabus pending</p>}
      </header>
      <div className="study-scroll">
        {temporary && <p className="storage-warning">Learning changes are available in this session only.</p>}
        {syllabus && entry ? <>
          <div className="study-switch" role="group" aria-label="Learning sections">
            <button aria-pressed={tab === "curriculum"} onClick={() => setTab("curriculum")}>Curriculum</button>
            <button aria-pressed={tab === "checkpoint"} onClick={() => setTab("checkpoint")}>Mini checkpoint</button>
          </div>
          {tab === "curriculum" ? <TopicList syllabus={syllabus} entry={entry} /> : <Checkpoint syllabus={syllabus} entry={entry} />}
        </> : job && "error" in job ? <section><h3>Syllabus unavailable</h3><p role="alert">{job.error}</p>
          <button className="study-button" onClick={() => void generate(offer)}>Retry syllabus</button></section>
          : <section aria-label="Generating syllabus"><h3>Generating your syllabus</h3>
            {job && "started" in job && <RequestFeedback startedAt={job.started} subject="syllabus" />}
            <div className="study-skeleton" aria-hidden="true"><i /><i /><i /></div></section>}
      </div>
      {syllabus && <footer className="study-footer">
        <p>{claimed ? "Self-reported skill claimed. Your claim is kept if topic progress changes."
          : complete ? `Add this self-reported skill to your current ${profileTarget} profile.` : "Complete all topics to claim this self-reported skill."}</p>
        {!claimed && <button className="study-button" disabled={!complete || analysisBusy} onClick={() => onClaim(offer.course)}>Claim Skill &amp; Re-Analyze</button>}
      </footer>}
    </div>
  </dialog>;
}
