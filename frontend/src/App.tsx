import { useState } from "react";
import { SkillProfile } from "./components/SkillProfile";
import { MarketOverview } from "./components/MarketOverview";
import { LearningRoadmap } from "./components/LearningRoadmap";
import { GroundedExplanation } from "./components/GroundedExplanation";
import { analyzeStudent } from "./services/analysisService";
import type { AnalysisRequest, AnalysisResponse } from "./types/analysis";
import "./App.css";

function App() {
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function analyze(request: AnalysisRequest) {
    setLoading(true);
    setAnalysis(null);
    setError("");
    try {
      setAnalysis(await analyzeStudent(request));
    } catch {
      setError("Check your connection and submit your profile again.");
    } finally {
      setLoading(false);
    }
  }

  const status = loading
    ? "Analyzing profile"
    : error
      ? "Request failed"
      : !analysis
        ? "Awaiting analysis"
        : analysis.status === "partial_success"
          ? "Explanation unavailable"
          : "Analysis complete";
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
            className={`status ${error || analysis?.status === "partial_success" ? "attention" : ""}`}
            role="status"
          >
            <i aria-hidden="true" />
            {status}
          </span>
        </div>
        <div className="workspace">
          <SkillProfile loading={loading} onAnalyze={analyze} />
          <div className="results" id="results">
            {error && (
              <p className="panel warning" role="alert">
                {error}
              </p>
            )}
            <MarketOverview analysis={analysis} />
            <LearningRoadmap analysis={analysis} />
            {analysis && <GroundedExplanation analysis={analysis} />}
          </div>
        </div>
      </main>
    </>
  );
}

export default App;
