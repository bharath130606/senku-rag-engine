import { useEffect, useState } from "react";
import { Icon } from "./Icon";

const LONG_WAIT_SECONDS = 20;

export function RequestFeedback({ startedAt }: { startedAt: number }) {
  const [elapsed, setElapsed] = useState(0);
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
          ? "This request is taking longer than usual. Keep this page open while SENKU waits for the response."
          : "Waiting for your analysis results."}
      </p>
    </div>
  );
}

export function ResultsSkeleton() {
  return (
    <>
      <section id="market" aria-label="Market overview">
        <div className="section-title">
          <h2>Market overview</h2>
        </div>
        <div className="metrics" aria-hidden="true">
          {["Job postings", "Matched skills", "Missing skills"].map((label) => (
            <div className="panel metric skeleton-metric" key={label}>
              <span className="metric-label">{label}</span>
              <i />
              <i />
            </div>
          ))}
        </div>
      </section>
      <section className="panel" aria-label="Market demand">
        <div className="panel-title">
          <Icon name="demand" />
          <h2>Market demand</h2>
        </div>
        <div className="skeleton-rows" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </section>
      <section className="panel" id="roadmap" aria-label="Learning roadmap">
        <div className="panel-title">
          <Icon name="roadmap" />
          <h2>Learning roadmap</h2>
        </div>
        <div className="skeleton-rows" aria-hidden="true">
          <i />
          <i />
        </div>
      </section>
    </>
  );
}
