import { startTransition, useOptimistic, useEffect, useRef, useState } from "react";
import { completedTopics, credit, enrollmentFor, nextTopic, type Enrollment } from "../learningStorage";
import { cohort, titleOf, originLabel, type RoadmapCourse, type Syllabus } from "../types/syllabus";
import { useLearning } from "../useLearning";
import { RequestFeedback } from "./RequestFeedback";
import { setWorkspaceHash, workspaceHash } from "../learningRoute";
import { LessonVideo } from "./LessonVideo";
import { ProgressRing } from "./LearningRoadmap";
import { Icon } from "./Icon";
import { TutorPanel } from "./TutorPanel";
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

export function CourseWorkspace({ entry, topicId, analysisBusy, profileTarget, onClaim }: {
  entry: Enrollment; topicId: string; analysisBusy: boolean; profileTarget: string; onClaim: (course: RoadmapCourse) => void;
}) {
  const { record, store, jobs, close, generate } = useLearning();
  const key = entry.courseId;
  const syllabus = record.syllabi[key];
  const job = jobs[key];
  const count = completedTopics(entry, syllabus);
  const course = entry.course;
  const title = titleOf(course);
  const complete = !!syllabus && count === syllabus.topics.length;
  const claimed = !!record.claims[key];
  const topic = syllabus?.topics.find(t => t.id === topicId) ?? (syllabus && nextTopic(entry, syllabus));
  const [checkpoint, setCheckpoint] = useState(false);
  const [menu, setMenu] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [topic?.id, checkpoint]);
  // Only a change of routed lesson updates resume state, including browser Back and Forward.
  const activeId = topic?.id;
  useEffect(() => {
    if (!activeId || activeId !== topicId) return;
    const current = enrollmentFor(store.get().record, key);
    if (!current || current.lastTopic === activeId) return;
    void store.change(r => {
      const e = enrollmentFor(r, key);
      if (e) { e.lastTopic = activeId; e.lastStudiedAt = new Date().toISOString(); }
    });
  }, [activeId, topicId, key, store]);
  useEffect(() => {
    if (topic && topic.id !== topicId) setWorkspaceHash(workspaceHash(key, topic.id), true);
    if (!syllabus && !job) void generate(entry);
  }, [topic, topicId, key, entry, syllabus, job, generate]);
  function select(id: string) {
    setCheckpoint(false); setMenu(false);
    if (id !== topicId) setWorkspaceHash(workspaceHash(key, id));
  }
  const [checkedIds, updateChecked] = useOptimistic(entry.completed, (ids, change: { id: string; checked: boolean }) =>
    change.checked ? [...new Set([...ids, change.id])] : ids.filter(id => id !== change.id));
  function mark(id: string, checked: boolean) {
    startTransition(async () => {
      updateChecked({ id, checked });
      await store.change(r => {
        const e = enrollmentFor(r, key);
        if (!e) return;
        e.lastTopic = id; e.lastStudiedAt = new Date().toISOString();
        if (checked && !e.completed.includes(id)) {
          e.completed.push(id); credit(r, key, "topic_completed", id);
        } else if (!checked) {
          e.completed = e.completed.filter(existing => existing !== id);
          delete e.finishedAt;
        }
      });
    });
  }
  return <section className="workspace" onKeyDown={e => { if (e.key === "Escape" && !document.fullscreenElement) close(); }} aria-label={title + " learning workspace"}>
    <aside className="curriculum-panel">
      <button className="text-link" onClick={close}>← Back to courses</button>
      <p className="origin-label">{originLabel(course)}</p><h2>{title}</h2><p>{cohort(course)}</p>
      {entry.market && <p>{entry.market.priority} priority · {entry.market.demand_percentage.toFixed(2)}% demand · {entry.market.job_demand} of {entry.market.total_postings} postings</p>}
      {syllabus && <><div className="course-meter"><strong>Course progress</strong><b>{Math.round(100 * count / syllabus.topics.length)}%</b>
        <progress className={complete ? "is-complete" : ""} aria-label="Course progress" max={syllabus.topics.length} value={count} /><small>{count} of {syllabus.topics.length} topics complete</small></div>
        <button className="curriculum-mobile secondary" aria-expanded={menu} aria-controls="curriculum-menu" onClick={() => setMenu(!menu)}>Course curriculum {menu ? "▴" : "▾"}</button>
        <nav id="curriculum-menu" className={menu ? "topic-nav expanded" : "topic-nav"} aria-label="Course curriculum">
          <h3>Course curriculum</h3><ol className="study-topics">
            {syllabus.topics.map(t => <li key={t.id}><button aria-current={!checkpoint && t.id === topic?.id ? "step" : undefined}
              className="lesson-toggle" onClick={() => select(t.id)}><span className="lesson-index">{t.sequence}</span>
              {t.title}<span className="completion-symbol" aria-label={entry.completed.includes(t.id) ? "completed" : "incomplete"}>{entry.completed.includes(t.id) ? "✓" : "○"}</span></button></li>)}
          </ol>
          <button className="secondary" aria-pressed={checkpoint} onClick={() => { setCheckpoint(true); setMenu(false); }}>Mini checkpoint</button>
          <div className="future-modules">{["Practice Lab", "Course Exam"].map(name => <p key={name}>{name} <small>Coming Soon</small></p>)}</div>
        </nav></>}
    </aside>
    <div className="lesson-main">
      <p className="crumb"><a href="#courses">My Courses</a> / {title}</p>
      {!topic || !syllabus ? job && "error" in job ? <section className="lesson-card"><h1>Syllabus unavailable</h1><p role="alert">{job.error}</p>
        <button className="study-button" onClick={() => void generate(entry)}>Retry syllabus</button></section>
        : <section className="lesson-card" aria-label="Generating syllabus"><h1>Generating your syllabus</h1>
          {job && "started" in job && <RequestFeedback startedAt={job.started} subject="syllabus" />}</section>
        : <><header className="lesson-heading"><span className="eyebrow">{checkpoint ? "Course checkpoint" : "Lesson " + String(topic.sequence).padStart(2, "0") + " / " + syllabus.topics.length}</span>
          <h1 tabIndex={-1} ref={heading}>{checkpoint ? "Check your understanding" : topic.title}</h1>
          </header>
          {checkpoint ? <div className="lesson-card"><Checkpoint key={key} syllabus={syllabus} entry={entry} />
            <button className="text-link" onClick={() => setCheckpoint(false)}>Return to lesson</button></div>
            : <><div className="lesson-stage"><div className="lesson-grid"><LessonVideo key={key + topic.id} courseId={key} topic={topic} />
              <section className="lesson-card cheat"><h2>Lesson objective</h2><p>{topic.learning_objective}</p>
                <h2><Icon name="evidence" /> Quick Cheat Sheet</h2>
                <ol>{topic.takeaways.map((s, i) => <li key={i}>{s}</li>)}</ol>
                {!!topic.evidence_ids?.length && <p className="subnote">Market evidence · {topic.evidence_ids.join(", ")}</p>}</section></div>
              <TutorPanel context={{
                course_id: key, course_title: titleOf(syllabus.course), course_origin: syllabus.course.origin,
                topic_id: topic.id, topic_title: topic.title, learning_objective: topic.learning_objective,
                takeaways: topic.takeaways,
              }} /></div>
              <div className="lesson-controls lesson-card">
                <button className="secondary" disabled={topic.sequence === 1} onClick={() => select(syllabus.topics[topic.sequence - 2].id)}>← Previous Topic</button>
                <label><input type="checkbox" checked={checkedIds.includes(topic.id)} onChange={e => mark(topic.id, e.target.checked)} /> Mark topic as completed</label>
                <button className="study-button" disabled={topic.sequence === syllabus.topics.length} onClick={() => select(syllabus.topics[topic.sequence].id)}>Next Topic →</button>
              </div></>}
          {!!syllabus.evidence?.length && <details className="study-evidence"><summary>Market evidence ({syllabus.evidence.length})</summary>
            <p>These postings informed the curriculum. AI-generated learning material has not been independently verified.</p>
            {syllabus.evidence.map(e => <p key={e.evidence_id}>{e.evidence_id} · {e.job_link} · Chunk {e.chunk_index}</p>)}</details>}
          <footer className="course-finish">
            <div className="achievement-summary"><div className="orbital-meter"><ProgressRing completed={count} total={syllabus.topics.length} decorative />
              <b aria-hidden="true">{Math.round(100 * count / syllabus.topics.length)}%</b></div>
              <div><h2>{complete ? "All topics complete" : "Course completion"}</h2>
                {!complete && <p>{syllabus.topics.length - count} {syllabus.topics.length - count === 1 ? "topic" : "topics"} remaining</p>}</div>
            </div>
            {course.origin === "roadmap" ? <><p>{claimed ? "Self-reported skill claimed. Your claim is kept if topic progress changes."
              : complete ? `Add this self-reported skill to your current ${profileTarget} profile.` : "Complete all topics to claim this self-reported skill."}</p>
              {!claimed && <button className="study-button" disabled={!complete || analysisBusy} onClick={() => onClaim(course)}>Claim Skill &amp; Re-Analyze</button>}</>
              : <><p>Self-directed learning · AI-generated material has not been independently verified.</p><button className="study-button"
                disabled={!complete} onClick={async () => {
                  if (entry.finishedAt) { select(syllabus.topics[0].id); return; }
                  await store.change(r => { const e = enrollmentFor(r, key); if (e && completedTopics(e, r.syllabi[key]) === syllabus.topics.length) e.finishedAt = new Date().toISOString(); });
                  location.hash = "courses";
                }}>{entry.finishedAt ? "Review Course" : "Complete Course"}</button></>}
          </footer></>}
    </div>
  </section>;
}
