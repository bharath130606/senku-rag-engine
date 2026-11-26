import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppShell, type Page } from "./components/AppShell";
import { SkillProfile } from "./components/SkillProfile";
import { SkillGap } from "./components/SkillGap";
import { MarketOverview, MarketDemand } from "./components/MarketOverview";
import { RecommendedCourses, RoleRoadmaps } from "./components/LearningRoadmap";
import { LearningOverview, MyCourses } from "./components/LearningActivity";
import { GroundedExplanation } from "./components/GroundedExplanation";
import { RequestFeedback, ResultsSkeleton } from "./components/RequestFeedback";
import { Icon } from "./components/Icon";
import { AnalysisRequestError, analyzeStudent } from "./services/analysisService";
import type { AnalysisRequest, AnalysisResponse } from "./types/analysis";
import "./App.css";

type RequestState =
  | { kind: "idle" }
  | { kind: "pending"; startedAt: number }
  | { kind: "complete"; analysis: AnalysisResponse }
  | { kind: "failed"; message: string };

function currentPage(): Page {
  switch (window.location.hash) {
    case "#courses": return "courses";
    case "#roadmaps": return "roadmaps";
    case "#practice": return "practice";
    case "#assessments": return "assessments";
    default: return "home";
  }
}

function ComingSoon({ page, onDiscover }: {
  page: "practice" | "assessments";
  onDiscover: () => void;
}) {
  const practice = page === "practice";
  return (
    <section className="coming-page">
      <h1>{practice ? "Practice Arena" : "Assessments"}</h1>
      <div className="coming-panel">
        <span className="coming-icon"><Icon name={practice ? "profile" : "matched"} /></span>
        <h2>Coming Soon</h2>
        <p>{practice ? "Practice exercises will appear here when they become available." : "Skill assessments will appear here when they become available."}</p>
        <button type="button" onClick={onDiscover}>Go to skill analyzer <Icon name="arrow" /></button>
      </div>
    </section>
  );
}

function App() {
  const [page, setPage] = useState<Page>(currentPage);
  const [state, setState] = useState<RequestState>({ kind: "idle" });
  const active = useRef<AbortController | null>(null);
  const focusAnalyzer = useRef(false);
  useEffect(() => () => active.current?.abort(), []);

  useEffect(() => {
    const syncPage = () => setPage(currentPage());
    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);

  function navigate(next: Page) {
    window.location.hash = next;
    setPage(next);
    const main = document.getElementById("dashboard");
    if (main?.contains(document.activeElement)) main.focus({ preventScroll: true });
  }

  function focusProfile() {
    const section = document.getElementById("profile");
    section?.scrollIntoView({ block: "start" });
    const control = section?.querySelector<HTMLSelectElement>("select:enabled");
    (control ?? section)?.focus({ preventScroll: true });
  }

  function discover() {
    if (page === "home") {
      focusProfile();
    } else {
      focusAnalyzer.current = true;
      navigate("home");
    }
  }

  useLayoutEffect(() => {
    if (page === "home" && focusAnalyzer.current) {
      focusAnalyzer.current = false;
      focusProfile();
    } else if (!["#profile", "#results", "#market", "#roadmap"].includes(window.location.hash)) {
      window.scrollTo(0, 0);
    }
  }, [page]);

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
            : "Arizon returned an unreadable response. Please retry.";
        setState({ kind: "failed", message });
      }
    } finally {
      if (active.current === controller) active.current = null;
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
    <AppShell page={page} onNavigate={navigate}>
      {/* Keeping the Home view mounted preserves form drafts and the active request timer. */}
      <div className="home-page" hidden={page !== "home"}>
        <header className="home-heading">
          <div>
            <p className="home-eyebrow">Your personal learning space</p>
            <h1>Your learning universe.</h1>
          </div>
          <span className={`home-status home-status-${state.kind}`} role="status">{status}</span>
        </header>
        <LearningOverview onDiscover={discover} onOpenCourses={() => navigate("courses")} />
        <SkillProfile
          loading={state.kind === "pending"}
          retry={state.kind === "failed"}
          onAnalyze={analyze}
          onProfileChange={() => {
            if (state.kind === "failed") setState({ kind: "idle" });
          }}
        >
          {state.kind === "pending" && <RequestFeedback startedAt={state.startedAt} />}
          {state.kind === "failed" && <p className="request-error" role="alert">{state.message}</p>}
        </SkillProfile>
        {page === "home" && <div className="home-results" id="results" aria-busy={state.kind === "pending"}>
          {state.kind === "pending" ? <ResultsSkeleton /> : (
            <>
              <MarketOverview analysis={analysis} missingCount={missing.length} />
              <RecommendedCourses analysis={analysis} onOpenRoadmap={() => navigate("roadmaps")} />
              {analysis && (
                <>
                  <div className="home-market-detail">
                    <MarketDemand analysis={analysis} />
                    <SkillGap analysis={analysis} missing={missing} />
                  </div>
                  <GroundedExplanation analysis={analysis} />
                </>
              )}
            </>
          )}
        </div>}
      </div>
      {page === "courses" && <MyCourses onDiscover={discover} />}
      {page === "roadmaps" && <RoleRoadmaps analysis={analysis} onAnalyze={discover} />}
      {(page === "practice" || page === "assessments") && <ComingSoon page={page} onDiscover={discover} />}
    </AppShell>
  );
}

export default App;
