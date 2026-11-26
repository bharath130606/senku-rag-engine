import { useId, useRef } from "react";
import type { AnalysisResponse, RoadmapItemResponse, TargetRoleResponse } from "../types/analysis";
import { CourseArtwork } from "./CourseArtwork";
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

function ProgressRing() {
  return (
    <svg className="course-progress" viewBox="0 0 24 24" role="img" aria-label="Not started">
      <title>Not started</title>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
    </svg>
  );
}

function SyllabusStatus() {
  return <span className="course-syllabus"><Icon name="evidence" /> Syllabus not generated</span>;
}

export function CourseCard({ item, target }: CourseProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const variant = (item.sequence - 1) % 3;

  return (
    <article className="course-card" aria-labelledby={titleId}>
      <div className={`course-cover course-theme-${variant}`}>
        <CourseArtwork variant={variant} />
        <span className="course-priority">{item.priority} priority</span>
        <ProgressRing />
      </div>
      <div className="course-body">
        <p className="course-target">{targetLabel(target)}</p>
        <h3 id={titleId}>{item.skill}</h3>
        <p className="course-demand"><Icon name="demand" /> {demandLabel(item)}</p>
        <p className="course-postings">{postingLabel(item)}</p>
        <SyllabusStatus />
        <button type="button" className="course-action"
          aria-label={`Course preview for ${item.skill}`} aria-haspopup="dialog"
          onClick={() => dialog.current?.showModal()}>
          Course preview <Icon name="arrow" />
        </button>
      </div>
      <dialog ref={dialog} className="course-dialog" aria-label={`${item.skill} course preview`}>
        <div className="preview-top">
          <span>Course preview</span>
          <form method="dialog">
            <button type="submit" className="preview-close" aria-label="Close preview" title="Close preview">
              <Icon name="close" />
            </button>
          </form>
        </div>
        <h2>{item.skill}</h2>
        <p className="preview-target">{targetLabel(target)}</p>
        <dl className="preview-facts">
          <div><dt>Market priority</dt><dd>{item.priority}</dd></div>
          <div><dt>Market demand</dt><dd>{demandLabel(item)}</dd></div>
          <div><dt>Supporting postings</dt><dd>{postingLabel(item)}</dd></div>
        </dl>
        <SyllabusStatus />
        <p className="preview-note">Curriculum generation will be available in Phase 2.</p>
      </dialog>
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
  return (
    <div className="role-roadmaps">
      <header className="roadmaps-header">
        <h1>Role Roadmaps</h1>
        <p>{analysis
          ? targetLabel(analysis.target_role)
          : "See which skills to learn next for your target role."}</p>
      </header>
      {analysis?.roadmap.items.length ? (
        <section className="pathway-panel" aria-labelledby="pathway-heading">
          <h2 id="pathway-heading">Your learning pathway</h2>
          <p>Skills are ordered by demand in your target cohort. Priority reflects hiring demand, independently of your proficiency.</p>
          <ol className="role-pathway" aria-label="Learning pathway">
            {analysis.roadmap.items.map((item) => (
              <li key={item.skill} value={item.sequence}>
                <span className="pathway-step" aria-label={`Step ${item.sequence}`}>
                  {String(item.sequence).padStart(2, "0")}
                </span>
                <div className="pathway-detail">
                  <h3>{item.skill}</h3>
                  <p><b>{demandLabel(item)}</b> <span>·</span> {postingLabel(item)}</p>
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
