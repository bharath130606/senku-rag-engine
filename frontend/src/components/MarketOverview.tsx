import type { AnalysisResponse } from "../types/analysis";
import { Icon, type IconName } from "./Icon";
import { roleLabels } from "./roleLabels";

function Metric({ label, icon, value, detail }: {
  label: string;
  icon: IconName;
  value?: number;
  detail: string;
}) {
  return (
    <div className={`analysis-panel metric metric-${icon}`}>
      <span className="metric-tile" aria-hidden="true"><Icon name={icon} /></span>
      <strong>
        {value === undefined ? (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">Awaiting analysis</span>
          </>
        ) : value.toLocaleString()}
      </strong>
      <span className="metric-label">{label}</span>
      <p>{detail}</p>
    </div>
  );
}

export function MarketOverview({ analysis, missingCount }: {
  analysis: AnalysisResponse | null;
  missingCount: number;
}) {
  return (
    <section id="market" aria-labelledby="market-title">
      <div className="market-heading">
        <h2 id="market-title">Market overview</h2>
        {analysis && (
          <details className="analyzed-profile">
            <summary>
              <span className="snapshot-label">Analyzed profile</span>
              {roleLabels[analysis.target_role.family]} · {analysis.target_role.seniority}
              <Icon name="down" />
            </summary>
            <p><strong>Submitted skills</strong> {analysis.student.current_skills.join(" · ")}</p>
          </details>
        )}
      </div>
      <div className="metrics">
        <Metric label="Job postings" icon="postings" value={analysis?.market_demand.total_postings} detail="In the target cohort" />
        <Metric label="Matched skills" icon="matched" value={analysis?.student.matched_skills.length} detail="Recognized in the catalog" />
        <Metric label="Missing skills" icon="gap" value={analysis ? missingCount : undefined} detail="Requested in this cohort" />
      </div>
    </section>
  );
}

export function MarketDemand({ analysis }: { analysis: AnalysisResponse }) {
  const statuses = new Map(
    analysis.skill_gap_analysis.skills.map((skill) => [skill.normalized_skill, skill.student_status]),
  );
  const demand = analysis.market_demand.skills.slice(0, 10);
  return (
    <section className="analysis-panel demand-panel" aria-labelledby="demand-title">
      <div className="analysis-heading">
        <Icon name="demand" />
        <h2 id="demand-title">Market demand</h2>
      </div>
      <p className="analysis-subtitle">Share of cohort postings that mention each skill.</p>
      {demand.length ? (
        <>
          <ul className="demand-list">
            {demand.map((skill) => {
              const status = statuses.get(skill.normalized_skill);
              return (
                <li key={skill.normalized_skill}>
                  <div className="demand-line">
                    <strong>{skill.normalized_skill}</strong>
                    {status && <span>{status === "MISSING" ? "Missing" : "In profile"}</span>}
                    <b>{skill.demand_percentage.toFixed(2)}%</b>
                  </div>
                  <div className="track" aria-hidden="true">
                    <i className={status === "MISSING" ? "missing" : undefined}
                      style={{ width: `${Math.max(0, Math.min(100, skill.demand_percentage))}%` }} />
                  </div>
                  <div className="chart-detail">
                    <span>{skill.classification === "TECHNICAL_CONCEPT" ? "Technical concept" : "Technical skill"}</span>
                    <span>{skill.job_demand} / {skill.total_postings} postings</span>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="chart-footnote">Each posting can mention more than one skill.</p>
        </>
      ) : (
        <p className="chart-footnote">This cohort returned no skill demand records.</p>
      )}
    </section>
  );
}
