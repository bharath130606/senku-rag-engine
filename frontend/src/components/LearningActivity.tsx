import { useId, useState } from "react";
import { activitySummary, completedTopics, isEnrollment, nextTopic, type LearningActivity, type Enrollment } from "../learningStorage";
import { cohort, originLabel, titleOf } from "../types/syllabus";
import { useLearning } from "../useLearning";
import { Brand } from "./Brand";
import { Icon } from "./Icon";
import { ProgressRing } from "./LearningRoadmap";
import "../learning.css";

function OrbitPlanet() {
  const id = useId();
  return (
    <svg className="orbit-planet" aria-hidden="true" focusable="false" viewBox="0 0 260 200">
      <defs>
        <radialGradient id={id + "-globe"} cx="28%" cy="22%" r="87%">
          <stop offset="0" stopColor="var(--planet-lit)" />
          <stop offset=".53" stopColor="var(--planet-mid)" />
          <stop offset="1" stopColor="var(--planet-shadow)" />
        </radialGradient>
        <clipPath id={id + "-edge"}>
          <circle r="55" />
        </clipPath>
      </defs>
      <g stroke="currentColor" fill="none" strokeWidth=".8">
        <ellipse cx="148" cy="102" rx="127" ry="49" transform="rotate(-31 148 102)" opacity=".28" strokeDasharray="2 5" />
        <ellipse cx="148" cy="102" rx="113" ry="41" transform="rotate(-31 148 102)" opacity=".6" />
      </g>
      <g transform="translate(149 99) rotate(25)">
        <circle r="55" fill={`url(#${id}-globe)`} />
        <g clipPath={`url(#${id}-edge)`} fill="none" stroke="currentColor" strokeWidth=".85" opacity=".62">
          <ellipse rx="35" ry="56" />
          <ellipse rx="13" ry="56" />
          {[-55, -37, -19, 0, 19, 37].map((y) => <path key={y} d={`M-60 ${y - 8} Q0 ${y + 25} 60 ${y - 8}`} />)}
        </g>
        <circle r="55" stroke="currentColor" fill="none" opacity=".65" />
      </g>
      <g transform="rotate(-31 148 102)" fill="none" stroke="currentColor" strokeLinecap="round">
        <path d="M35 102a113 41 0 0 0 226 0" strokeWidth="1.5" />
        <path d="M52 119c37 28 140 31 185 8" strokeWidth=".8" opacity=".5" />
      </g>
      <circle cx="203" cy="37" r="4.2" fill="var(--lime)" />
      <g fill="currentColor">
        <circle cx="76" cy="147" r="1.6" />
        <circle cx="52" cy="65" r="1.1" />
        <circle cx="233" cy="130" r="1.4" />
        <path d="m65 35 1.7 5.1 5.1 1.7-5.1 1.7L65 49l-1.7-5.5-5.1-1.7 5.1-1.7Z" />
        <path d="m204 148 1.2 3.8 3.8 1.2-3.8 1.2-1.2 3.8-1.2-3.8-3.8-1.2 3.8-1.2Z" />
      </g>
    </svg>
  );
}

function ResumeLearning({ onDiscover, onOpenCourses }: { onDiscover: () => void; onOpenCourses: () => void }) {
  const { record, open } = useLearning();
  const recent = record.enrollments.filter(isEnrollment).filter(entry => {
    const syllabus = record.syllabi[entry.courseId];
    return syllabus && completedTopics(entry, syllabus) < syllabus.topics.length;
  }).sort((a, b) => Date.parse(b.lastStudiedAt) - Date.parse(a.lastStudiedAt))[0];
  const syllabus = recent && record.syllabi[recent.courseId];
  return <section className="resume-section" aria-label="Resume learning">
    <div className="section-head"><h2>Resume Learning</h2><a className="text-link" href="#courses" onClick={e => { e.preventDefault(); onOpenCourses(); }}>View All →</a></div>
    <div className="resume-light"><span className="resume-badge" aria-hidden="true"><Icon name="play" /></span>
      {recent && syllabus ? <><div className="resume-detail"><h3>{titleOf(recent.course)}</h3>
        <p>Next: {nextTopic(recent, syllabus).title}</p><small>{completedTopics(recent, syllabus)} of {syllabus.topics.length} topics complete</small>
        <progress aria-label="Course progress" max={syllabus.topics.length} value={completedTopics(recent, syllabus)} /></div>
        <button className="resume-play" aria-label="Resume learning" onClick={() => void open(recent)}><Icon name="play" /></button></>
        : <div className="resume-detail"><h3>No course to resume yet</h3><p>Start a course to pick up here where you left off.</p>
          <button className="text-link" onClick={onDiscover}>Explore Skill Analyzer →</button></div>}
    </div>
  </section>;
}

function CalendarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="16" rx="3" />
      <path d="M7.5 3v4m9-4v4m-13 3h17m-12.7 4 2.7 2.7 5-5" />
    </svg>
  );
}

function dayCount(value: number) {
  return `${value} ${value === 1 ? "day" : "days"}`;
}

function ConsistencyTracker({ activity }: { activity: LearningActivity[] }) {
  const { current, longest, calendar } = activitySummary(activity);
  const active = calendar.filter((day) => day.active);
  return (
    <section className="activity-card" aria-labelledby="consistency-heading">
      <h2 id="consistency-heading"><CalendarIcon /> Learning consistency</h2>
      <dl className="activity-streaks">
        <div><dt>Current streak</dt><dd>{dayCount(current)}</dd></div>
        <div><dt>Longest streak</dt><dd>{dayCount(longest)}</dd></div>
      </dl>
      <div className="activity-calendar" role="img" aria-label={active.length
        ? `Learning activity in the last 8 weeks on ${active.map((day) => day.date).join(", ")}`
        : "No learning activity recorded in the last 8 weeks"}>
        {calendar.map((day) => (
          <span key={day.date} className={`activity-day${day.active ? " is-active" : ""}`} aria-hidden="true" />
        ))}
      </div>
      <p className="activity-caption">
        <span>Last 8 weeks</span>
        <span>{active.length} active {active.length === 1 ? "day" : "days"}</span>
      </p>
    </section>
  );
}

export function LearningOverview({ onDiscover, onOpenCourses }: {
  onDiscover: () => void;
  onOpenCourses: () => void;
}) {
  const { record } = useLearning();
  return (
    <div className="home-page">
      <header className="orbit-banner"><div><Brand inverse /><h1>LEARN BEYOND <em>LIMITS</em></h1></div><OrbitPlanet /></header>
      <ResumeLearning onDiscover={onDiscover} onOpenCourses={onOpenCourses} />
      <div className="home-columns"><section className="home-paths"><h2>Explore your workspace</h2>
        <div className="path-grid">{([
          ["analyzer", "Skill Analyzer", "Find skills for your target role", "demand"],
          ["generator", "Course Generator", "Build a course around your goal", "roadmap"],
          ["courses", "My Courses", "Open your learning library", "evidence"],
        ] as const).map(([dest, name, desc, icon]) => <a href={"#" + dest} key={dest}><Icon name={icon} /><strong>{name}</strong><small>{desc}</small><b aria-hidden="true"><Icon name="external" /></b></a>)}</div>
      </section><ConsistencyTracker activity={record.activity} /></div>
      {!!record.enrollments.filter(isEnrollment).length && <section><h2>Recent courses</h2><ul className="library-grid recent-grid">
        {record.enrollments.filter(isEnrollment).sort((a,b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt)).slice(0,3).map(entry => <EnrolledCourse entry={entry} key={entry.courseId} />)}
      </ul></section>}
    </div>
  );
}

const courseStates = { enrolled: "Enrolled", in_progress: "In progress", completed: "Completed" };

function EnrolledCourse({ entry }: { entry: Enrollment }) {
  const { record, open } = useLearning();
  const syllabus = record.syllabi[entry.courseId];
  const count = completedTopics(entry, syllabus);
  return <li className="enrolled-course">
    <span className="library-course-icon"><Icon name="evidence" /></span>
    <ProgressRing completed={count} total={syllabus?.topics.length} />
    <h2>{titleOf(entry.course)}</h2><p>{originLabel(entry.course)} · {cohort(entry.course)}</p>
    {entry.market && <p>{entry.market.priority} priority · {entry.market.demand_percentage.toFixed(2)}% demand · {entry.market.job_demand} of {entry.market.total_postings} postings</p>}
    <p>{syllabus ? `${count} of ${syllabus.topics.length} topics complete` : "Syllabus pending"}</p>
    {record.claims[entry.courseId] && <p>Skill claimed</p>}
    <button className="course-action" onClick={() => open(entry)}>
      {count === syllabus?.topics.length ? "Review course" : "Resume learning"} <Icon name="arrow" />
    </button>
  </li>;
}

function LibraryIllustration() {
  return (
    <svg className="library-illustration" viewBox="0 0 148 96" aria-hidden="true">
      <ellipse cx="74" cy="76" rx="57" ry="9" fill="var(--selected)" />
      <g fill="var(--selected)" stroke="var(--violet)" strokeWidth="2" strokeLinejoin="round">
        <path d="m37 30 37 14 37-14v35L74 82 37 66Z" />
        <path d="m40 25 34 12 34-12v35L74 75 40 61Z" fill="var(--panel)" />
        <path d="m43 21 31 10 31-10v34L74 68 43 56Z" />
        <path d="M74 31v37m-21-37 13 5m-13 4 13 5m16-8 15-5m-15 13 15-5" fill="none" />
      </g>
      <path d="m112 8 2.1 5.8L120 16l-5.9 2.1L112 24l-2.1-5.9L104 16l5.9-2.2Z" fill="var(--lime)" stroke="var(--violet)" strokeWidth="1.2" />
      <circle cx="28" cy="39" r="2" fill="var(--violet)" />
    </svg>
  );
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
  return (
    <div className="course-library">
      <h1>My Courses</h1>
      {enrollments.length > 0 ? (
        <div>
          <div className="library-filters" role="group" aria-label="Filter courses">
            {["All courses", "Roadmap courses", "Custom courses", "In progress", "Completed"].map(label => <button key={label} aria-pressed={label === filter}
              onClick={() => setFilter(label)}>{label}</button>)}
          </div>
          {visible.length ? <ul className="library-grid" aria-label="Enrolled courses">
            {visible.map(e => isEnrollment(e) ? <EnrolledCourse key={e.courseId} entry={e} />
              : <li className="enrolled-course" key={e.courseId}><h2>{e.skill}</h2><p>{courseStates[e.status]}</p>
                <p>Earlier enrollment · target context unavailable</p></li>)}
          </ul> : <p>No courses in this group.</p>}
        </div>
      ) : (
        <section className="library-empty" aria-labelledby="library-empty-title">
          <LibraryIllustration />
          <h2 id="library-empty-title">No enrolled courses yet</h2>
          <p>Use the skill analyzer to discover courses for your target role.</p>
          <button type="button" className="learning-action" onClick={onDiscover}>
            Go to skill analyzer <Icon name="arrow" />
          </button>
        </section>
      )}
    </div>
  );
}
