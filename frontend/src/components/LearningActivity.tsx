import { useState } from "react";
import { activitySummary, completedTopics, isEnrollment, nextTopic, type LearningActivity, type Enrollment } from "../learningStorage";
import { cohort, originLabel, titleOf } from "../types/syllabus";
import { useLearning } from "../useLearning";
import { HomeHero } from "./HomeHero";
import { Icon } from "./Icon";
import { FeatureArt } from "./FeatureArt";
import { KnowledgeCover } from "./CourseArtwork";
import { ProgressRing } from "./LearningRoadmap";
import "../learning.css";

function ResumeLearning({ onDiscover, onOpenCourses }: { onDiscover: () => void; onOpenCourses: () => void }) {
  const { record, open } = useLearning();
  const recent = record.enrollments.filter(isEnrollment).filter(entry => {
    const syllabus = record.syllabi[entry.courseId];
    return syllabus && completedTopics(entry, syllabus) < syllabus.topics.length;
  }).sort((a, b) => Date.parse(b.lastStudiedAt) - Date.parse(a.lastStudiedAt))[0];
  const syllabus = recent && record.syllabi[recent.courseId];
  const done = recent && syllabus ? completedTopics(recent, syllabus) : 0;
  return <section className="resume-section" aria-label="Resume learning">
    <div className="section-head"><h2>Resume Learning</h2>
      <a className="text-link" href="#courses" onClick={e => { e.preventDefault(); onOpenCourses(); }}>View All <Icon name="arrow" /></a></div>
    <div className="resume-body">
      {recent && syllabus ? <>
        <div className="resume-detail"><span className="eyebrow">{originLabel(recent.course)}</span>
          <h3>{titleOf(recent.course)}</h3><p className="resume-cohort">{cohort(recent.course)}</p>
          <p>Next: {nextTopic(recent, syllabus).title}</p>
          <button className="primary" onClick={() => void open(recent)}><Icon name="play" /> Resume learning</button>
        </div>
        <div className="resume-progress"><div className="orbital-meter"><ProgressRing completed={done} total={syllabus.topics.length} />
          <b aria-hidden="true">{Math.round(done / syllabus.topics.length * 100)}%</b></div>
          <small>{done} of {syllabus.topics.length} topics complete</small></div>
      </> : <>
        <div className="resume-detail"><h3>No course to resume yet</h3><p>Start a course to pick up here where you left off.</p>
          <button className="primary" onClick={onDiscover}>Explore Skill Analyzer <Icon name="arrow" /></button></div>
        <div className="resume-empty-art"><FeatureArt kind="library" /></div>
      </>}
    </div>
  </section>;
}

function dayCount(value: number) {
  return `${value} ${value === 1 ? "day" : "days"}`;
}

function ConsistencyTracker({ activity }: { activity: LearningActivity[] }) {
  const { current, longest, calendar } = activitySummary(activity);
  const active = calendar.filter((day) => day.active);
  return <section className="activity-card" aria-labelledby="consistency-heading">
    <h2 id="consistency-heading">Learning consistency</h2>
    <dl className="activity-streaks">
      <div><dt>Current streak</dt><dd>{dayCount(current)}</dd></div>
      <div><dt>Longest streak</dt><dd>{dayCount(longest)}</dd></div>
    </dl>
    <div className="activity-calendar" role="img" aria-label={active.length
      ? `Learning activity in the last 8 weeks on ${active.map((day) => day.date).join(", ")}`
      : "No learning activity recorded in the last 8 weeks"}>
      {calendar.map((day) => <span key={day.date} title={day.date} className={`activity-day${day.active ? " is-active" : ""}`} aria-hidden="true" />)}
    </div>
    <p className="activity-caption"><span>Last 8 weeks</span><span>{active.length} active {active.length === 1 ? "day" : "days"}</span></p>
  </section>;
}

const gateways = [
  ["analyzer", "Skill Analyzer", "Find skills for your target role."],
  ["generator", "Course Generator", "Build a course around your goal."],
  ["tutor", "AI Tutor", "Study with your local AI tutor."],
] as const;

export function LearningOverview({ onDiscover, onOpenCourses }: { onDiscover: () => void; onOpenCourses: () => void }) {
  const { record } = useLearning();
  const recent = record.enrollments.filter(isEnrollment).sort((a,b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt)).slice(0,3);
  return <div className="learning-home">
    <HomeHero />
    <div className="home-columns"><ResumeLearning onDiscover={onDiscover} onOpenCourses={onOpenCourses} />
      <ConsistencyTracker activity={record.activity} /></div>
    <section className="home-paths"><div className="section-head"><h2>Intelligence gateways</h2>
      <a className="text-link" href="#courses">My Courses <Icon name="arrow" /></a></div>
      <div className="path-grid">{gateways.map(([dest, name, desc]) => <a href={"#" + dest} className={"gateway gateway-" + dest} key={dest}>
        <div className="gateway-illustration"><FeatureArt kind={dest} /></div>
        <div className="gateway-copy"><h3>{name}</h3><p>{desc}</p></div>
        <span className="gateway-arrow" aria-hidden="true"><Icon name="external" /></span>
      </a>)}</div>
    </section>
    {recent.length > 0 && <section><h2>Recent courses</h2><ul className="library-grid recent-grid">
      {recent.map(entry => <EnrolledCourse recent entry={entry} key={entry.courseId} />)}</ul></section>}
  </div>;
}

const courseStates = { enrolled: "Enrolled", in_progress: "In progress", completed: "Completed" };

function EnrolledCourse({ entry, recent = false }: { entry: Enrollment; recent?: boolean }) {
  const { record, open } = useLearning();
  const syllabus = record.syllabi[entry.courseId];
  const count = completedTopics(entry, syllabus);
  const complete = count === syllabus?.topics.length;
  const Title = recent ? "h3" : "h2";
  return <li className="enrolled-course">
    <KnowledgeCover identity={entry.courseId} />
    <div className="library-course-body"><span className="eyebrow">{originLabel(entry.course)}</span>
      <Title>{titleOf(entry.course)}</Title><p>{cohort(entry.course)}</p>
      {entry.market && <p>{entry.market.priority} priority · {entry.market.demand_percentage.toFixed(2)}% demand · {entry.market.job_demand} of {entry.market.total_postings} postings</p>}
      <div className="library-progress">
        {syllabus && <b>{Math.round(100 * count / syllabus.topics.length)}%</b>}
        <p>{syllabus ? `${count} of ${syllabus.topics.length} topics complete` : "Syllabus pending"}</p>
        {syllabus && <progress className={complete ? "is-complete" : ""} aria-label="Course progress" max={syllabus.topics.length} value={count} />}
      </div>
      {record.claims[entry.courseId] && <p className="claimed"><Icon name="matched" /> Skill claimed</p>}
      <button className="course-action" onClick={() => open(entry)}>{complete ? "Review course" : "Resume learning"} <Icon name="arrow" /></button>
    </div>
  </li>;
}

export function MyCourses({ onDiscover }: { onDiscover: () => void }) {
  const { record } = useLearning();
  const { enrollments } = record;
  const [filter, setFilter] = useState("All courses");
  const visible = enrollments.filter(e => {
    if (filter === "All courses") return true;
    if (filter === "Roadmap courses" || filter === "Custom courses") return isEnrollment(e) && e.course.origin === (filter === "Roadmap courses" ? "roadmap" : "custom");
    const done = isEnrollment(e) ? completedTopics(e, record.syllabi[e.courseId]) === record.syllabi[e.courseId]?.topics.length
      : e.status === "completed";
    return filter === "Completed" ? done : !done;
  });
  return <section className="course-library">
    <header className="library-heading"><h1>My Courses</h1><p>{enrollments.length} enrolled {enrollments.length === 1 ? "course" : "courses"}</p></header>
    {enrollments.length > 0 ? <>
      <div className="library-filters" role="group" aria-label="Filter courses">
        {["All courses", "Roadmap courses", "Custom courses", "In progress", "Completed"].map(label => <button key={label}
          aria-pressed={label === filter} onClick={() => setFilter(label)}>{label}</button>)}
      </div>
      {visible.length ? <ul className="library-grid" aria-label="Enrolled courses">
        {visible.map(e => isEnrollment(e) ? <EnrolledCourse key={e.courseId} entry={e} />
          : <li className="enrolled-course" key={e.courseId}><KnowledgeCover identity={e.courseId} />
            <div className="library-course-body"><h2>{e.skill}</h2><p>{courseStates[e.status]}</p>
              <p>Earlier enrollment · target context unavailable</p></div></li>)}
      </ul> : <p className="lesson-card">No courses in this group.</p>}
    </> : <section className="library-empty feature-surface" aria-labelledby="library-empty-title">
      <FeatureArt kind="library" /><h2 id="library-empty-title">No enrolled courses yet</h2>
      <p>Use the skill analyzer to discover courses for your target role.</p>
      <button type="button" className="learning-action" onClick={onDiscover}>Go to skill analyzer <Icon name="arrow" /></button>
    </section>}
  </section>;
}
