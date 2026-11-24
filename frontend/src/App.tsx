import { useEffect, useRef, useState } from "react";
import { SkillProfile } from "./components/SkillProfile";
import { SkillGap } from "./components/SkillGap";
import { MarketOverview } from "./components/MarketOverview";
import { LearningRoadmap } from "./components/LearningRoadmap";
import { GroundedExplanation } from "./components/GroundedExplanation";
import { RequestFeedback, ResultsSkeleton } from "./components/RequestFeedback";
import { AnalysisRequestError, analyzeStudent } from "./services/analysisService";
import type { AnalysisRequest, AnalysisResponse } from "./types/analysis";
import "./App.css";

type RequestState =
  | { kind: "idle" }
  | { kind: "pending"; startedAt: number }
  | { kind: "complete"; analysis: AnalysisResponse }
  | { kind: "failed"; message: string };

const idle = { kind: "idle" } as const;

function App() {
  const [state, setState] = useState<RequestState>(idle);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function analyze(request: AnalysisRequest) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setState({ kind: "pending", startedAt: performance.now() });
    try {
      const analysis = await analyzeStudent(request, controller.signal);
      if (!controller.signal.aborted) setState({ kind: "complete", analysis });
    } catch (error) {
      if (!controller.signal.aborted) {
        const message =
          error instanceof AnalysisRequestError
            ? error.message
            : "SENKU returned an unreadable response. Please retry.";
        setState({ kind: "failed", message });
      }
    } finally {
      active.current = null;
    }
  }

  const analysis = state.kind === "complete" ? state.analysis : null;
  const missing =
    analysis?.skill_gap_analysis.skills.filter((s) => s.student_status === "MISSING") ?? [];
  const status = {
    idle: "Awaiting analysis",
    pending: "Analyzing profile",
    failed: "Request failed",
    complete:
      analysis?.status === "partial_success"
        ? "Results ready · explanation unavailable"
        : "Analysis complete",
  }[state.kind];
  return (
    <>
      <a className="skip-link" href="#dashboard">
        Skip to dashboard
      </a>
      <header className="masthead">
        <div className="frame masthead-inner">
          <a className="brand" href="#dashboard" aria-label="SENKU dashboard">
            <img src="/favicon.svg" alt="" />
            SENKU
          </a>
          <span className="brand-description">Career intelligence</span>
          <nav aria-label="Dashboard sections">
            <a href="#profile">Skill profile</a>
            <a href="#market">Market overview</a>
            <a href="#roadmap">Roadmap</a>
          </nav>
        </div>
      </header>
      <main id="dashboard" className="frame" tabIndex={-1}>
        <div className="page-heading">
          <div>
            <h1>Career dashboard</h1>
            <p>Compare your skills with hiring demand and plan what to learn next.</p>
          </div>
          <span
            className={`status ${state.kind === "failed" || analysis?.status === "partial_success" ? "attention" : ""}`}
            role="status"
          >
            <i aria-hidden="true" />
            {status}
          </span>
        </div>
        <div className="workspace">
          <SkillProfile
            loading={state.kind === "pending"}
            retry={state.kind === "failed"}
            onAnalyze={analyze}
            onProfileChange={() => {
              if (!active.current) setState(idle);
            }}
          >
            {state.kind === "pending" && <RequestFeedback startedAt={state.startedAt} />}
            {state.kind === "failed" && (
              <p className="request-error" role="alert">
                {state.message}
              </p>
            )}
            {analysis && (
              <a className="results-link" href="#market">
                View analysis results ↓
              </a>
            )}
          </SkillProfile>
          <div className="results" id="results" aria-busy={state.kind === "pending"}>
            {state.kind === "pending" ? (
              <ResultsSkeleton />
            ) : (
              <>
                <MarketOverview analysis={analysis} missingCount={missing.length} />
                {!analysis && <LearningRoadmap analysis={null} />}
              </>
            )}
          </div>
          {analysis && <SkillGap analysis={analysis} missing={missing} />}
        </div>
        {analysis && (
          <div className="insights">
            <LearningRoadmap analysis={analysis} />
            <GroundedExplanation analysis={analysis} />
          </div>
        )}
      </main>
    </>
  );
}

export default App;
