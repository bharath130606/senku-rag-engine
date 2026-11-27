import { useEffect, useState } from "react";
import { Icon } from "./Icon";

const LONG_WAIT_SECONDS = 20;

export function RequestFeedback({ startedAt, subject = "analysis" }: { startedAt: number; subject?: "analysis" | "syllabus" }) {
  const [elapsed, setElapsed] = useState(() => Math.floor((performance.now() - startedAt) / 1000));
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((performance.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  return (
    <div className="request-feedback">
      <div className="elapsed">
        <Icon name="clock" />
        <span>Elapsed time</span>
        <span role="timer" aria-live="off">
          {elapsed}s
        </span>
      </div>
      <p role="status">
        {elapsed >= LONG_WAIT_SECONDS
          ? "This request is taking longer than usual. Keep this page open while Arizon waits for the response."
          : `Waiting for your ${subject} results.`}
      </p>
    </div>
  );
}

export function ResultsSkeleton() {
  return (
    <>
      <section id="market" aria-label="Market overview">
        <div className="market-heading">
          <h2>Market overview</h2>
        </div>
        <div className="metrics" aria-hidden="true">
          {["Job postings", "Matched skills", "Missing skills"].map((label) => (
            <div className="analysis-panel metric skeleton-metric" key={label}>
              <span className="metric-label">{label}</span>
              <i />
              <i />
            </div>
          ))}
        </div>
      </section>
      <section className="analysis-panel" aria-label="Market demand">
        <div className="analysis-heading">
          <Icon name="demand" />
          <h2>Market demand</h2>
        </div>
        <div className="skeleton-rows" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </section>
      <section className="analysis-panel" aria-label="Recommended skill courses">
        <div className="analysis-heading">
          <Icon name="roadmap" />
          <h2>Recommended skill courses</h2>
        </div>
        <div className="skeleton-rows" aria-hidden="true">
          <i />
          <i />
        </div>
      </section>
    </>
  );
}
