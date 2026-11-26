import type { AnalysisResponse, SkillGapItemResponse } from "../types/analysis";
import { Icon } from "./Icon";

export function SkillGap({
  analysis,
  missing,
}: {
  analysis: AnalysisResponse;
  missing: SkillGapItemResponse[];
}) {
  return (
    <section className="analysis-panel skill-gap" aria-labelledby="gap-title">
      <div className="analysis-heading">
        <Icon name="matched" />
        <h2 id="gap-title">Skill gap analysis</h2>
      </div>
      <p className="analysis-subtitle">Catalog matches reflect your self-reported skills.</p>
      <div className="gap-groups">
        <div>
          <h3>Matched skills</h3>
          {analysis.student.matched_skills.length ? (
            <ul className="chips matched">
              {analysis.student.matched_skills.map((s) => (
                <li key={s.input_skill}>
                  {s.normalized_skill}
                  <small>{s.classification === "TECHNICAL_CONCEPT" ? "Concept" : "Skill"}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p>No catalog matches.</p>
          )}
        </div>
        <div>
          <h3>Missing skills</h3>
          {missing.length ? (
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
  );
}
