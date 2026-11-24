import type { AnalysisResponse } from "../types/analysis";
import { Icon } from "./Icon";

export function LearningRoadmap({ analysis }: { analysis: AnalysisResponse | null }) {
  const items = analysis?.roadmap.items ?? [];
  return (
    <section id="roadmap" className="panel" aria-labelledby="roadmap-title">
      <div className="panel-title">
        <Icon name="roadmap" />
        <h2 id="roadmap-title">Learning roadmap</h2>
      </div>
      <p className="subtitle">Up to five missing skills, prioritized by distinct job demand.</p>
      {items.length ? (
        <ol className="roadmap-list">
          {items.map((item) => (
            <li key={item.sequence}>
              <span className="sequence" aria-label={`Step ${item.sequence}`}>
                {String(item.sequence).padStart(2, "0")}
              </span>
              <div>
                <strong>{item.skill}</strong>
                <p>
                  {item.demand_percentage.toFixed(2)}% demand ·{" "}
                  {item.status === "NOT_STARTED" && "Not started"}
                </p>
              </div>
              <span className={`priority ${item.priority}`}>
                {item.priority} · {item.priority === "P1" ? "Higher priority" : "Next priority"}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty-line">
          {analysis
            ? "No missing skills were selected for this roadmap."
            : "Your learning priorities will appear after analysis."}
        </p>
      )}
    </section>
  );
}
