import { useId } from "react";
import type { AnalysisResponse, RoadmapItemResponse, TargetRoleResponse } from "../types/analysis";
import { completedTopics, enrollmentFor } from "../learningStorage";
import { useLearning } from "../useLearning";
import { courseKey, offering } from "../types/syllabus";
import { KnowledgeCover } from "./CourseArtwork";
import { FeatureArt } from "./FeatureArt";
import { Icon } from "./Icon";
import { roleLabels } from "./roleLabels";
import "../courses.css";

type CourseProps = {
  item: RoadmapItemResponse;
  target: TargetRoleResponse;
};

const targetLabel = (target: TargetRoleResponse) => `${roleLabels[target.family]} · ${target.seniority}`;
const demandLabel = (item: RoadmapItemResponse) => `${item.demand_percentage.toFixed(2)}% demand`;
const postingLabel = (item: RoadmapItemResponse) => `${item.job_demand} of ${item.total_postings} postings`;

export function ProgressRing({ completed, total, decorative = false }: { completed: number; total?: number; decorative?: boolean }) {
  const percent = total ? Math.round(100 * completed / total) : 0;
  return (
    <svg className="course-progress" viewBox="0 0 24 24" aria-hidden={decorative || undefined}
      role={total ? "progressbar" : "img"} aria-label={total ? "Course progress" : "Not started"}
      aria-valuenow={total ? completed : undefined} aria-valuemax={total} aria-valuemin={total ? 0 : undefined}
      aria-valuetext={total ? `${completed} of ${total} topics` : undefined}>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" opacity=".45" strokeWidth="2.5" />
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2.5" pathLength="100"
        strokeDasharray={`${percent} 100`} transform="rotate(-90 12 12)" />
    </svg>
  );
}

export function CourseCard({ item, target }: CourseProps) {
  const { record, open, jobs } = useLearning();
  const offer = offering(item, target);
  const key = courseKey(offer.course);
  const entry = enrollmentFor(record, key);
  const syllabus = record.syllabi[key];
  const total = syllabus?.topics.length;
  const completed = entry ? completedTopics(entry, syllabus) : 0;
  const job = jobs[key];
  const action = !entry ? "Start learning" : completed === total ? "Review course" : "Resume learning";
  const titleId = useId();

  return (
    <article className="course-card" aria-labelledby={titleId}>
      <KnowledgeCover identity={key}>
        <span className="course-priority" data-priority={item.priority}>{item.priority} priority</span>
        <ProgressRing completed={completed} total={total} />
      </KnowledgeCover>
      <div className="course-body">
        <p className="course-target">{targetLabel(target)}</p>
        <h3 id={titleId}>{item.skill}</h3>
        <p className="course-demand"><Icon name="demand" /> {demandLabel(item)}</p>
        <p className="course-postings">{postingLabel(item)}</p>
        <span className="course-syllabus"><Icon name="evidence" />
          {total ? `${completed} of ${total} topics complete` : job && "started" in job ? "Generating syllabus" : "Syllabus not generated"}
        </span>
        <button type="button" className="course-action" aria-label={`${action} · ${item.skill}`}
          onClick={() => open(offer)}>{action} <Icon name="arrow" /></button>
      </div>
    </article>
  );
}

export function RecommendedCourses({ analysis, onOpenRoadmap }: {
  analysis: AnalysisResponse | null;
  onOpenRoadmap: () => void;
}) {
  return (
    <section className="course-section" id="roadmap" aria-labelledby="courses-title">
      <div className="course-section-heading">
        <h2 id="courses-title">Recommended skill courses</h2>
        {analysis && <button className="roadmap-link" type="button" onClick={onOpenRoadmap}>
          View role roadmap <Icon name="arrow" />
        </button>}
      </div>
      {analysis?.roadmap.items.length ? (
        <ol className="course-grid">
          {analysis.roadmap.items.map((item) => (
            <li key={item.skill} value={item.sequence}>
              <CourseCard item={item} target={analysis.target_role} />
            </li>
          ))}
        </ol>
      ) : (
        <div className="courses-empty">
          <span className="courses-empty-symbol" aria-hidden="true"><Icon name="evidence" /></span>
          <div>
            <h3>{analysis ? "No missing skills selected" : "Discover your next skill"}</h3>
            <p>{analysis
              ? `No missing skills were selected for ${targetLabel(analysis.target_role)}.`
              : "Analyze your skills to see course recommendations based on hiring demand."}</p>
          </div>
        </div>
      )}
    </section>
  );
}

export function RoleRoadmaps({ analysis, onAnalyze }: {
  analysis: AnalysisResponse | null;
  onAnalyze: () => void;
}) {
  const cohortPostings = analysis?.market_demand.total_postings;
  const sharedCohort = analysis?.roadmap.items.every(item => item.total_postings === cohortPostings);
  return (
    <div className="role-roadmaps">
      <header className="roadmaps-header feature-surface">
        <div><h1 className="display-heading">Role Roadmaps</h1>
          <p className="banner-description">{analysis ? targetLabel(analysis.target_role) : "See which skills to learn next for your target role."}</p>
          {analysis && <div className="roadmap-facts">
            <span>{analysis.roadmap.items.length} recommended {analysis.roadmap.items.length === 1 ? "skill" : "skills"}</span>
            {sharedCohort && cohortPostings !== undefined && <span>{cohortPostings.toLocaleString()} cohort postings</span>}
          </div>}
        </div>
        <FeatureArt kind="roadmaps" />
      </header>
      {analysis?.roadmap.items.length ? (
        <section className="pathway-panel" aria-labelledby="pathway-heading">
          <h2 id="pathway-heading">Your learning pathway</h2>
          <p>Skills are ordered by demand in your target cohort. Priority reflects hiring demand, independently of your proficiency.</p>
          <ol className="role-pathway" aria-label="Learning pathway">
            {analysis.roadmap.items.map((item) => (
              <li key={item.skill} value={item.sequence} data-priority={item.priority}>
                <span className="pathway-step" aria-label={`Step ${item.sequence}`}>
                  {String(item.sequence).padStart(2, "0")}
                </span>
                <div className="pathway-detail">
                  <h3>{item.skill}</h3>
                  <p>{postingLabel(item)}</p>
                </div>
                <div className="pathway-demand"><b>{item.demand_percentage.toFixed(2)}%</b><small>Market demand</small>
                  <div className="track" aria-hidden="true"><i style={{width: `${Math.max(0, Math.min(100, item.demand_percentage))}%`}} /></div>
                </div>
                <span className="pathway-priority">{item.priority} priority</span>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <div className="courses-empty">
          <span className="courses-empty-symbol" aria-hidden="true"><Icon name="roadmap" /></span>
          <div>
            <h2>{analysis ? "No missing skills selected" : "Your roadmap starts with an analysis"}</h2>
            <p>{analysis ? "Your latest analysis returned an empty learning pathway."
              : "Analyze your skills to build a pathway from the skills employers request."}</p>
          </div>
        </div>
      )}
      <button type="button" className="back-to-analyzer" onClick={onAnalyze}>Back to analyzer <Icon name="arrow" /></button>
    </div>
  );
}
