import { useId, useState } from "react";
import { activitySummary, completedTopics, isEnrollment, nextTopic, type LearningActivity, type Enrollment } from "../learningStorage";
import { cohort } from "../types/syllabus";
import { useLearning } from "../useLearning";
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
  const hasCourses = record.enrollments.length > 0;
  const recent = record.enrollments.filter(isEnrollment).filter(entry => {
    const syllabus = record.syllabi[entry.courseId];
    return !syllabus || completedTopics(entry, syllabus) < syllabus.topics.length;
  }).sort((a, b) => Date.parse(b.lastStudiedAt) - Date.parse(a.lastStudiedAt))[0];
  const syllabus = recent && record.syllabi[recent.courseId];
  const detail = recent ? syllabus
    ? `${completedTopics(recent, syllabus)} of ${syllabus.topics.length} topics complete · Up next: ${nextTopic(recent, syllabus).title}`
    : "Your curriculum is pending."
    : hasCourses ? "Visit your library to review your courses." : "Analyze your skills to find your next course.";

  return (
    <section className="resume-card" aria-label="Resume learning">
      <OrbitPlanet />
      <div className="resume-content">
        <div className="resume-label"><Icon name="evidence" /> Resume learning</div>
        <h2>{recent ? recent.course.skill_name : hasCourses ? "Your courses are here." : "Your journey starts here."}</h2>
        <p>{detail}</p>
        <button className="learning-action" type="button" onClick={recent ? () => open(recent) : hasCourses ? onOpenCourses : onDiscover}>
          {recent ? "Resume learning" : hasCourses ? "View my courses" : "Discover skills"} <Icon name="arrow" />
        </button>
      </div>
    </section>
  );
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
    <div className="learning-overview">
      <ResumeLearning onDiscover={onDiscover} onOpenCourses={onOpenCourses} />
      <ConsistencyTracker activity={record.activity} />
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
    <h2>{entry.course.skill_name}</h2><p>{cohort(entry.course)}</p>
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
            {["All courses", "In progress", "Completed"].map(label => <button key={label} aria-pressed={label === filter}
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
