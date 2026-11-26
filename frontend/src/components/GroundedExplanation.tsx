import type { AnalysisResponse } from "../types/analysis";
import { Icon } from "./Icon";

export function GroundedExplanation({ analysis }: { analysis: AnalysisResponse }) {
  const grounded = analysis.grounded_explanation;
  const content = grounded?.explanation;
  const required = analysis.explanation_status !== "not_required";
  return (
    <>
      <section className="analysis-panel explanation-panel" aria-labelledby="explanation-title">
        <div className="analysis-heading">
          <Icon name="evidence" />
          <h2 id="explanation-title">Grounded explanation</h2>
        </div>
        {grounded && content ? (
          <>
            <h3>Why {content.skill}?</h3>
            <p>{content.why_it_matters}</p>
            <p className="source-meta">
              {grounded.provider} · {grounded.evidence_count} evidence{" "}
              {grounded.evidence_count === 1 ? "record" : "records"}
            </p>
            {content.employer_expectations.length > 0 && (
              <div className="detail">
                <h4>Employer expectations</h4>
                {content.employer_expectations.map((item, i) => (
                  <p key={i}>
                    <strong>{item.expectation}</strong> {item.explanation}
                    <small>{item.evidence_ids.join(" · ")}</small>
                  </p>
                ))}
              </div>
            )}
            {content.learning_direction.length > 0 && (
              <div className="detail">
                <h4>Suggested learning direction</h4>
                {content.learning_direction.map((item, i) => (
                  <p key={i}>
                    <strong>{item.topic}</strong> {item.reason}
                    <small>{item.evidence_ids.join(" · ")}</small>
                  </p>
                ))}
              </div>
            )}
            {content.evidence_summary.length > 0 && (
              <div className="detail">
                <h4>Evidence references</h4>
                <dl>
                  {content.evidence_summary.map((item) => (
                    <div key={item.evidence_id}>
                      <dt>{item.evidence_id}</dt>
                      <dd>{item.relevance}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            {content.limitations.length > 0 && (
              <div className="detail">
                <h4>Explanation limitations</h4>
                <ul>
                  {content.limitations.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <h3 className={required ? "amber-text" : ""}>
              {required ? "Explanation unavailable" : "Explanation not required"}
            </h3>
            <p>
              {required
                ? "You can still use the market demand, skill gaps and learning roadmap. Run another analysis to request an explanation again."
                : "The roadmap has no missing skill that needs an explanation."}
            </p>
          </>
        )}
      </section>
      <section className="analysis-panel limitations" aria-labelledby="limitations-title">
        <h2 id="limitations-title">Analysis limitations</h2>
        {analysis.limitations.length > 0 ? (
          <ul>
            {analysis.limitations.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        ) : (
          <p>No additional limitations were returned.</p>
        )}
      </section>
    </>
  );
}
