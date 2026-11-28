import { useState } from "react";
import { courseKey, type CustomCourse, type Level } from "../types/syllabus";
import { useLearning } from "../useLearning";
import { RequestFeedback } from "./RequestFeedback";

export function CourseGenerator() {
  const { record, jobs, generate, open } = useLearning();
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState<Level>("beginner");
  const [goal, setGoal] = useState("");
  const course: CustomCourse = { origin: "custom", title: subject.trim(), subject: subject.trim(), learning_level: level, learning_goal: goal.trim() };
  const key = courseKey(course);
  const job = jobs[key];
  const busy = !!job && "started" in job;
  const saved = Object.values(record.syllabi).filter(s => s.course.origin === "custom");
  return <div className="generator"><header><h1>Course Generator</h1>
    <p>Choose a subject and learning level to build a self-directed course.</p></header>
    <div className="generator-grid"><form className="lesson-card generator-form" onSubmit={e => { e.preventDefault(); if (course.subject && !busy) void generate({ course }); }}>
      <label htmlFor="subject">What do you want to learn?</label><input id="subject" required maxLength={160} placeholder="e.g. Linux system administration"
        value={subject} onChange={e => setSubject(e.target.value)} disabled={busy} />
      <label htmlFor="level">Learning level</label><select id="level" value={level} disabled={busy} onChange={e => setLevel(e.target.value as Level)}>
        {["Beginner", "Intermediate", "Advanced"].map(l => <option key={l} value={l.toLowerCase()}>{l}</option>)}</select>
      <label htmlFor="goal">Learning goal <small>(optional)</small></label><textarea id="goal" maxLength={500} rows={3}
        value={goal} onChange={e => setGoal(e.target.value)} disabled={busy} />
      <p className="subnote">AI-generated material has not been independently verified. Custom courses do not use labor-market evidence.</p>
      <button className="study-button" disabled={busy || !course.subject}>{busy ? "Generating course…" : job && "error" in job ? "Retry generation" : "Generate my course"}</button>
      {job && "started" in job && <RequestFeedback startedAt={job.started} subject="syllabus" />}
      {job && "error" in job && <p role="alert">{job.error}</p>}
    </form><section className="generated-courses" aria-label="Generated courses"><h2>Generated courses</h2>
      {!saved.length && <p>Your generated syllabi will appear here for review before enrollment.</p>}
      {saved.map(s => s.course.origin === "custom" && <article className="lesson-card" key={courseKey(s.course)}>
        <span className="eyebrow">Self-directed · {s.course.learning_level}</span><h3>{s.course.title}</h3>
        <p>{s.topics.length} topics · 3 checkpoint questions</p>
        <details><summary>Preview curriculum</summary><ol>{s.topics.map(t => <li key={t.id}>{t.title}</li>)}</ol></details>
        <button className="study-button" onClick={() => void open({ course: s.course })}>
          {record.enrollments.some(e => e.courseId === courseKey(s.course)) ? "Open course" : "Start Learning"}</button>
      </article>)}</section></div></div>;
}
