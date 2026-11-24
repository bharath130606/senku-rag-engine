import type { AnalysisResponse } from "../types/analysis";
import { Icon, type IconName } from "./Icon";
import { roleLabels } from "./roleLabels";

function Metric({
  name,
  icon,
  value,
  detail,
  tone = "",
}: {
  name: string;
  icon: IconName;
  value?: number;
  detail: string;
  tone?: string;
}) {
  return (
    <div className={`panel metric ${tone}`}>
      <div className="metric-label">
        <span className="icon-tile">
          <Icon name={icon} />
        </span>
        {name}
      </div>
      <strong>
        {value === undefined ? (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">Awaiting analysis</span>
          </>
        ) : (
          value.toLocaleString()
        )}
      </strong>
      <p>{detail}</p>
    </div>
  );
}

export function MarketOverview({ analysis }: { analysis: AnalysisResponse | null }) {
  const missing = analysis?.skill_gap_analysis.skills.filter((s) => s.student_status === "MISSING");
  const statuses = new Map(
    analysis?.skill_gap_analysis.skills.map((s) => [s.normalized_skill, s.student_status]),
  );
  const demand = analysis?.market_demand.skills.slice(0, 10) ?? [];
  return (
    <>
      <section id="market" aria-labelledby="market-title">
        <div className="section-title">
          <h2 id="market-title">Market overview</h2>
          {analysis && (
            <span className="cohort">
              {roleLabels[analysis.target_role.family]} · {analysis.target_role.seniority}
            </span>
          )}
        </div>
        <div className="metrics">
          <Metric
            name="Job postings"
            icon="postings"
            value={analysis?.market_demand.total_postings}
            detail="In the target cohort"
          />
          <Metric
            name="Matched skills"
            icon="matched"
            tone="teal"
            value={analysis?.student.matched_skills.length}
            detail="Recognized in the catalog"
          />
          <Metric
            name="Missing skills"
            icon="gap"
            tone="amber"
            value={missing?.length}
            detail="Gaps in market demand"
          />
        </div>
      </section>
      <section className="panel" aria-labelledby="demand-title">
        <div className="panel-title">
          <Icon name="demand" />
          <h2 id="demand-title">Market demand</h2>
        </div>
        <p className="subtitle">Share of cohort postings that mention each skill.</p>
        {demand.length ? (
          <>
            <ul className="demand-list">
              {demand.map((skill) => {
                const status = statuses.get(skill.normalized_skill);
                return (
                  <li key={skill.normalized_skill}>
                    <div className="demand-line">
                      <strong>{skill.normalized_skill}</strong>
                      <span className={status === "MISSING" ? "amber-text" : ""}>
                        {status === "MISSING"
                          ? "Missing"
                          : status === "ALREADY_HAVE"
                            ? "In profile"
                            : ""}
                      </span>
                      <b>{skill.demand_percentage.toFixed(2)}%</b>
                    </div>
                    <div className="track" aria-hidden="true">
                      <i
                        className={status === "MISSING" ? "missing" : ""}
                        style={{ width: `${Math.max(0, Math.min(100, skill.demand_percentage))}%` }}
                      />
                    </div>
                    <div className="chart-detail">
                      <span>
                        {skill.classification === "TECHNICAL_CONCEPT"
                          ? "Technical concept"
                          : "Technical skill"}
                      </span>
                      <span>
                        {skill.job_demand} / {skill.total_postings} postings
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="footnote">Each posting can mention more than one skill.</p>
          </>
        ) : (
          <div className="empty-chart">
            <span className="empty-symbol">
              <Icon name="demand" />
            </span>
            <h3>{analysis ? "No demand records" : "Your demand chart starts here"}</h3>
            <p>
              {analysis
                ? "This cohort returned no skill demand records."
                : "Analyze your profile to see which skills employers request."}
            </p>
          </div>
        )}
      </section>
      {analysis && (
        <section className="panel" aria-labelledby="gap-title">
          <div className="panel-title">
            <Icon name="matched" />
            <h2 id="gap-title">Skill gap analysis</h2>
          </div>
          <p className="subtitle">Catalog matches reflect your self-reported skills.</p>
          <div className="gap-groups">
            <div>
              <h3>Matched skills</h3>
              {analysis.student.matched_skills.length ? (
                <ul className="chips matched">
                  {analysis.student.matched_skills.map((s) => (
                    <li key={s.input_skill}>
                      {s.normalized_skill}
                      <small>
                        {s.classification === "TECHNICAL_CONCEPT" ? "Concept" : "Skill"}
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No catalog matches.</p>
              )}
            </div>
            <div>
              <h3>Missing skills</h3>
              {missing?.length ? (
                <ul className="chips missing">
                  {missing.map((s) => (
                    <li key={s.normalized_skill}>{s.normalized_skill}</li>
                  ))}
                </ul>
              ) : (
                <p>No gaps returned for this cohort.</p>
              )}
            </div>
            <div>
              <h3>Unmatched inputs</h3>
              {analysis.student.unmatched_skills.length ? (
                <ul className="chips">
                  {analysis.student.unmatched_skills.map((s) => (
                    <li key={s.input_skill}>{s.input_skill}</li>
                  ))}
                </ul>
              ) : (
                <p>All submitted skills were recognized.</p>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
