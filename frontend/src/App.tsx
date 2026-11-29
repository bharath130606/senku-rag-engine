import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppShell, type Page } from "./components/AppShell";
import { CourseWorkspace } from "./components/CourseWorkspace";
import { CourseGenerator } from "./components/CourseGenerator";
import { TutorPanel } from "./components/TutorPanel";
import { TutorProvider } from "./useTutor";
import { useHash, readWorkspace } from "./learningRoute";
import { LearningProvider, useLearning } from "./useLearning";
import { courseKey, normalize, type RoadmapCourse } from "./types/syllabus";
import { completedTopics, enrollmentFor } from "./learningStorage";
import { roleLabels } from "./components/roleLabels";
import { SkillProfile, type ProfileDraft } from "./components/SkillProfile";
import { SkillGap } from "./components/SkillGap";
import { MarketOverview, MarketDemand } from "./components/MarketOverview";
import { RecommendedCourses, RoleRoadmaps } from "./components/LearningRoadmap";
import { LearningOverview, MyCourses } from "./components/LearningActivity";
import { GroundedExplanation } from "./components/GroundedExplanation";
import { RequestFeedback, ResultsSkeleton } from "./components/RequestFeedback";
import { Icon } from "./components/Icon";
import { FeatureArt } from "./components/FeatureArt";
import { AnalysisRequestError, analyzeStudent } from "./services/analysisService";
import type { AnalysisRequest, AnalysisResponse } from "./types/analysis";
import "./App.css";
import "./workspace.css";

type RequestState =
  | { kind: "idle" }
  | { kind: "pending"; startedAt: number }
  | { kind: "complete"; analysis: AnalysisResponse }
  | { kind: "failed"; message: string };

function currentPage(hash: string): Page {
  switch (hash) {
    case "#analyzer": return "analyzer";
    case "#generator": return "generator";
    case "#tutor": return "tutor";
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
      <div className="coming-panel feature-surface">
        <FeatureArt kind={practice ? "practice" : "assessments"} />
        <span className="availability-label">Coming Soon</span>
        <h2 className="display-heading">{practice ? "Build through practice." : "Understand through evaluation."}</h2>
        <p className="banner-description">{practice ? "Practice exercises will appear here when they become available." : "Skill assessments will appear here when they become available."}</p>
        <button type="button" onClick={onDiscover}>Go to skill analyzer <Icon name="arrow" /></button>
      </div>
    </section>
  );
}

function App() {
  const learning = useLearning();
  const [profile, setProfile] = useState<ProfileDraft>(() => {
    const skills = ["Python", "PostgreSQL", "PyTorch", "Git", "Docker"];
    for (const { course } of Object.values(learning.record.claims)) {
      if (!skills.some(skill => normalize(skill) === course.skill_key)) skills.push(course.skill_name);
    }
    return { skills, skillInput: "", role: "AI_ML", seniority: "Associate" };
  });
  const claiming = useRef(false);
  const hash = useHash();
  const inWorkspace = hash.startsWith("#/learn/");
  const route = readWorkspace(hash);
  const entry = route && enrollmentFor(learning.record, route.key);
  const page = inWorkspace ? "courses" : currentPage(hash);
  const [state, setState] = useState<RequestState>({ kind: "idle" });
  const active = useRef<AbortController | null>(null);
  const focusAnalyzer = useRef(false);
  useEffect(() => () => active.current?.abort(), []);

  function navigate(next: Page) {
    window.location.hash = next;
    window.dispatchEvent(new Event("hashchange"));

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
    if (page === "analyzer") {
      focusProfile();
    } else {
      focusAnalyzer.current = true;
      navigate("analyzer");
    }
  }

  useLayoutEffect(() => {
    if (page === "analyzer" && focusAnalyzer.current) {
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

  async function claim(course: RoadmapCourse) {
    if (claiming.current || active.current) return;
    claiming.current = true;
    try {
      const key = courseKey(course);
      let skill: string | undefined;
      await learning.store.change(r => {
        const entry = enrollmentFor(r, key);
        const syllabus = r.syllabi[key];
        if (!entry || !syllabus || syllabus.course.origin !== "roadmap" || r.claims[key] || completedTopics(entry, syllabus) !== syllabus.topics.length) return;
        r.claims[key] = { course: syllabus.course, claimedAt: new Date().toISOString() };
        skill = syllabus.course.skill_name;
      });
      if (!skill) return;
      const skills = [...profile.skills];
      for (const candidate of [profile.skillInput.trim(), skill]) {
        if (candidate && !skills.some(s => normalize(s) === normalize(candidate))) skills.push(candidate);
      }
      setProfile(prev => ({ ...prev, skills, skillInput: "" }));
      navigate("analyzer");
      requestAnimationFrame(focusProfile);
      await analyze({ current_skills: skills, target_role_family: profile.role, target_seniority: profile.seniority });
    } finally {
      claiming.current = false;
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
    <AppShell page={page} onNavigate={navigate} learning={inWorkspace}>
      {learning.temporary && <p className="storage-warning">Browser storage is unavailable or incompatible. Learning changes are available in this session only.</p>}
      {page === "home" && <LearningOverview onDiscover={discover} onOpenCourses={() => navigate("courses")} />}
      {/* Keep the analyzer draft and elapsed timer alive across navigation. */}
      <div className="home-page" hidden={page !== "analyzer"}>
        <header className="home-heading feature-surface">
          <div>
            <h1 className="display-heading">Skill Analyzer</h1>
            <p className="banner-description">Compare your skills with hiring demand in your target cohort.</p>
            <span className={`home-status home-status-${state.kind}`} role="status">{status}</span>
          </div>
          <FeatureArt kind="analyzer" />
        </header>
        <div className="analysis-workstation">
          <SkillProfile
            profile={profile}
            update={changes => setProfile(prev => ({ ...prev, ...changes }))}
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
          <div className="home-results" id="results" aria-busy={state.kind === "pending"}>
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
          </div>
        </div>
      </div>
      {page === "generator" && <CourseGenerator />}
      {page === "tutor" && <TutorPanel />}
      {page === "courses" && <div hidden={inWorkspace}><MyCourses onDiscover={discover} /></div>}
      {inWorkspace && !entry && <section className="lesson-card"><h1>Course unavailable</h1><p>This course could not be found in this browser.</p><a className="text-link" href="#courses">Return to My Courses</a></section>}
      {page === "roadmaps" && <RoleRoadmaps analysis={analysis} onAnalyze={discover} />}
      {(page === "practice" || page === "assessments") && <ComingSoon page={page} onDiscover={discover} />}
      {route && entry && <CourseWorkspace key={entry.courseId} entry={entry} topicId={route.topic}
        analysisBusy={state.kind === "pending"} profileTarget={`${roleLabels[profile.role]} · ${profile.seniority}`}
        onClaim={course => void claim(course)} />}
    </AppShell>
  );
}

export default function LearningApp() {
  return <LearningProvider><TutorProvider><App /></TutorProvider></LearningProvider>;
}
