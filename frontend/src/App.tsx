
import { useState, type FormEvent } from "react";
import "./App.css";

import { analyzeStudent } from "./services/analysisService";

import type {
  AnalysisResponse,
  RoleFamily,
  SeniorityLevel,
} from "./types/analysis";

const initialSkills = ["Python", "PostgreSQL", "PyTorch", "Git", "Docker"];

function App() {
  const [skills, setSkills] = useState(initialSkills);
  const [skillInput, setSkillInput] = useState("");

  const [role, setRole] = useState<RoleFamily>("AI_ML");
  const [seniority, setSeniority] = useState<SeniorityLevel>("Associate");

  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function addSkill() {
    const nextSkill = skillInput.trim();

    if (!nextSkill) return;

    const alreadyExists = skills.some(
      (skill) => skill.toLowerCase() === nextSkill.toLowerCase(),
    );

    if (!alreadyExists) {
      setSkills((current) => [...current, nextSkill]);
    }

    setSkillInput("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (skills.length === 0) {
      setError("Please add at least one skill before analyzing.");
      return;
    }

    setLoading(true);
    setError("");
    setAnalysis(null);

    try {
      const result = await analyzeStudent({
        current_skills: skills,
        target_role_family: role,
        target_seniority: seniority,
      });

      setAnalysis(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred while analyzing your profile.",
      );
    } finally {
      setLoading(false);
    }
  }

  const explanation = analysis?.grounded_explanation?.explanation;

  const demandSkills = analysis?.market_demand.skills ?? [];

  const roadmapItems = analysis?.roadmap.items ?? [];

  const missingSkills =
    analysis?.skill_gap_analysis.skills.filter(
      (item) => item.student_status === "MISSING",
    ) ?? [];

  const matchedSkills = analysis?.student.matched_skills ?? [];

  const unmatchedSkills = analysis?.student.unmatched_skills ?? [];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" aria-label="SENKU home">
          <span className="brand-mark">S</span>
          <span className="brand-name">
            SENKU<span>.</span>
          </span>
        </a>

        <div className="sidebar-label">WORKSPACE</div>

        <nav className="side-nav" aria-label="Main navigation">
          <a className="nav-link active" href="#overview">
            <span className="nav-icon">◫</span>
            Overview
          </a>

          <a className="nav-link" href="#profile">
            <span className="nav-icon">◎</span>
            Skill profile
          </a>

          <a className="nav-link" href="#market">
            <span className="nav-icon">⌁</span>
            Market demand
          </a>

          <a className="nav-link" href="#roadmap">
            <span className="nav-icon">↗</span>
            Learning roadmap
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className="status-dot" />

            <div>
              <strong>MVP workspace</strong>
              <span>Development preview</span>
            </div>
          </div>

          <div className="sidebar-version">SENKU · VERSION 1.0</div>
        </div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> <strong>Overview</strong>
          </div>

          <div className="topbar-right">
            <span className="preview-label">
              <span className="status-dot" />
              {analysis ? "LIVE API DATA" : "READY TO ANALYZE"}
            </span>

            <div className="avatar" aria-label="Student profile">
              ST
            </div>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-section">
            <div>
              <div className="eyebrow">
                YOUR CAREER INTELLIGENCE WORKSPACE
              </div>

              <h1>
                Build skills that <span>move you forward.</span>
              </h1>

              <p>
                Understand what the market needs, identify your skill gaps,
                and follow a roadmap grounded in real job-posting data.
              </p>
            </div>

            <div className="welcome-decoration" aria-hidden="true">
              <div className="orbit orbit-one" />
              <div className="orbit orbit-two" />
              <div className="orbit-core">S</div>
            </div>
          </section>

          {/* Student profile */}

          <section className="profile-panel panel" id="profile">
            <div className="section-heading">
              <div>
                <div className="eyebrow">01 / YOUR PROFILE</div>
                <h2>Set your career direction</h2>
                <p>Tell SENKU what you know and where you want to go.</p>
              </div>

              <span className="step-tag">PROFILE INPUT</span>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="form-grid">
                <label className="field">
                  <span>Target role family</span>

                  <select
                    value={role}
                    onChange={(event) =>
                      setRole(event.target.value as RoleFamily)
                    }
                  >
                    <option value="SOFTWARE">Software Engineering</option>
                    <option value="DATA">Data</option>
                    <option value="AI_ML">AI / Machine Learning</option>
                    <option value="CLOUD">Cloud</option>
                    <option value="SECURITY">Security</option>
                    <option value="QA">Quality Assurance</option>
                    <option value="ARCHITECTURE">Architecture</option>
                  </select>
                </label>

                <label className="field">
                  <span>Target seniority</span>

                  <select
                    value={seniority}
                    onChange={(event) =>
                      setSeniority(event.target.value as SeniorityLevel)
                    }
                  >
                    <option value="Associate">Associate</option>
                    <option value="Mid senior">Mid senior</option>
                  </select>
                </label>
              </div>

              <div className="field skills-field">
                <span>Your current skills</span>

                <div className="skill-input-wrap">
                  <div className="skill-chips">
                    {skills.map((skill) => (
                      <span className="skill-chip" key={skill}>
                        {skill}

                        <button
                          type="button"
                          aria-label={`Remove ${skill}`}
                          onClick={() =>
                            setSkills((current) =>
                              current.filter((item) => item !== skill),
                            )
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}

                    <input
                      value={skillInput}
                      onChange={(event) =>
                        setSkillInput(event.target.value)
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addSkill();
                        }
                      }}
                      placeholder="Add a skill..."
                      aria-label="Add a skill"
                    />
                  </div>

                  <button
                    className="add-skill-button"
                    type="button"
                    onClick={addSkill}
                  >
                    + Add
                  </button>
                </div>

                <small>
                  Skills are self-reported and are not verified proficiency
                  scores.
                </small>
              </div>

              <div className="form-footer">
                <span className="form-hint">
                  You can update your profile at any time.
                </span>

                <button
                  className="primary-button"
                  type="submit"
                  disabled={loading}
                >
                  {loading ? "Analyzing..." : "Analyze my profile"}
                  <span>{loading ? "..." : "→"}</span>
                </button>
              </div>

              {error && (
                <p className="preview-notice" role="alert">
                  {error}
                </p>
              )}

              {loading && (
                <p className="preview-notice" role="status">
                  SENKU is analyzing your skills against the selected job
                  market. Please wait...
                </p>
              )}
            </form>
          </section>

          {/* Analysis results */}

          {analysis && (
            <>
              <section className="section-block" id="market">
                <div className="section-heading section-heading-outside">
                  <div>
                    <div className="eyebrow">
                      02 / MARKET INTELLIGENCE
                    </div>

                    <h2>Your target role, in numbers</h2>

                    <p>
                      Demand based on the selected job-posting cohort.
                    </p>
                  </div>

                  <span className="cohort-pill">
                    {analysis.target_role.family} ·{" "}
                    {analysis.target_role.seniority}
                  </span>
                </div>

                <div className="metric-grid">
                  <article className="metric-card">
                    <div className="metric-top">
                      <span>JOB POSTINGS</span>
                      <span className="metric-icon">▤</span>
                    </div>

                    <strong>
                      {analysis.market_demand.total_postings.toLocaleString()}
                    </strong>

                    <p>In the selected cohort</p>
                  </article>

                  <article className="metric-card">
                    <div className="metric-top">
                      <span>MATCHED SKILLS</span>
                      <span className="metric-icon">◎</span>
                    </div>

                    <strong>{matchedSkills.length}</strong>

                    <p>Recognized technical skills and concepts</p>
                  </article>

                  <article className="metric-card accent-card">
                    <div className="metric-top">
                      <span>MISSING SKILLS</span>
                      <span className="metric-icon">↗</span>
                    </div>

                    <strong>{missingSkills.length}</strong>

                    <p>Skills not present in your declared profile</p>
                  </article>
                </div>

                <div className="panel demand-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Skills the market asks for</h3>
                      <p>
                        Share of job postings mentioning each skill.
                      </p>
                    </div>

                    <span className="mini-label">TOP DEMAND</span>
                  </div>

                  {demandSkills.length > 0 ? (
                    <div className="demand-list">
                      {demandSkills.slice(0, 10).map((skill, index) => (
                        <div
                          className="demand-row"
                          key={skill.normalized_skill}
                        >
                          <div className="demand-rank">
                            {String(index + 1).padStart(2, "0")}
                          </div>

                          <div className="demand-name">
                            <strong>{skill.normalized_skill}</strong>

                            <span>
                              {skill.classification === "TECHNICAL_CONCEPT"
                                ? "Concept"
                                : "Technical skill"}
                            </span>
                          </div>

                          <div className="demand-bar-track">
                            <div
                              className="demand-bar-fill"
                              style={{
                                width: `${Math.min(
                                  skill.demand_percentage,
                                  100,
                                )}%`,
                              }}
                            />
                          </div>

                          <div className="demand-value">
                            <strong>
                              {skill.demand_percentage.toFixed(2)}%
                            </strong>

                            <span>
                              {skill.job_demand} / {skill.total_postings} jobs
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>No market demand records were returned.</p>
                  )}

                  <p className="data-footnote">
                    Demand percentages can overlap because one job posting
                    may mention multiple skills.
                  </p>
                </div>
              </section>

              {/* Skill matching */}

              <section className="section-block">
                <div className="section-heading section-heading-outside">
                  <div>
                    <div className="eyebrow">03 / YOUR SKILL GAP</div>
                    <h2>What you have versus what you need</h2>
                    <p>
                      Skill matching based on SENKU's canonical skill
                      catalog.
                    </p>
                  </div>
                </div>

                <div className="lower-grid">
                  <div className="panel roadmap-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Matched skills</h3>
                        <p>Skills recognized in the SENKU catalog.</p>
                      </div>

                      <span className="mini-label">
                        {matchedSkills.length} MATCHED
                      </span>
                    </div>

                    <div className="roadmap-list">
                      {matchedSkills.length > 0 ? (
                        matchedSkills.map((skill) => (
                          <div
                            className="roadmap-row"
                            key={skill.normalized_skill}
                          >
                            <div className="roadmap-number">✓</div>

                            <div className="roadmap-info">
                              <strong>{skill.normalized_skill}</strong>
                              <span>
                                {skill.classification.replaceAll("_", " ")}
                              </span>
                            </div>

                            <span className="priority-tag p2">
                              MATCHED
                            </span>
                          </div>
                        ))
                      ) : (
                        <p>No skills matched the catalog.</p>
                      )}
                    </div>

                    <div className="data-footnote">
                      A catalog match does not verify actual proficiency.
                    </div>
                  </div>

                  <div className="panel roadmap-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Unmatched input skills</h3>
                        <p>
                          Inputs not recognized by the canonical catalog.
                        </p>
                      </div>

                      <span className="mini-label">
                        {unmatchedSkills.length} UNMATCHED
                      </span>
                    </div>

                    <div className="roadmap-list">
                      {unmatchedSkills.length > 0 ? (
                        unmatchedSkills.map((skill, index) => (
                          <div className="roadmap-row" key={`${skill.input_skill}-${index}`}>
                            <div className="roadmap-number">?</div>

                            <div className="roadmap-info">
                              <strong>{skill.input_skill}</strong>
                              <span>Not found in canonical catalog</span>
                            </div>

                            <span className="priority-tag p1">
                              UNMATCHED
                            </span>
                          </div>
                        ))
                      ) : (
                        <p>All submitted skills were recognized.</p>
                      )}
                    </div>

                    <div className="data-footnote">
                      Unmatched inputs are preserved rather than fuzzy-matched.
                    </div>
                  </div>
                </div>
              </section>

              {/* Roadmap */}

              <section className="section-block" id="roadmap">
                <div className="section-heading section-heading-outside">
                  <div>
                    <div className="eyebrow">04 / LEARNING ROADMAP</div>
                    <h2>Turn gaps into progress</h2>
                    <p>
                      Prioritized skills based on distinct job demand.
                    </p>
                  </div>
                </div>

                <div className="lower-grid">
                  <div className="panel roadmap-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Your learning roadmap</h3>
                        <p>
                          Highest-priority missing skills for your target role.
                        </p>
                      </div>

                      <span className="mini-label">
                        {roadmapItems.length} SKILLS
                      </span>
                    </div>

                    <div className="roadmap-list">
                      {roadmapItems.length > 0 ? (
                        roadmapItems.map((item) => (
                          <div className="roadmap-row" key={item.sequence}>
                            <div className="roadmap-number">
                              {item.sequence}
                            </div>

                            <div className="roadmap-info">
                              <strong>{item.skill}</strong>

                              <span>
                                {item.demand_percentage.toFixed(2)}% job
                                demand
                              </span>
                            </div>

                            <span
                              className={`priority-tag ${item.priority.toLowerCase()}`}
                            >
                              {item.priority}
                            </span>

                            <span className="roadmap-status">
                              {item.status.replaceAll("_", " ")}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p>
                          No missing skills were selected for the roadmap.
                        </p>
                      )}
                    </div>

                    <div className="roadmap-legend">
                      <span>
                        <i className="legend-dot p1" /> P1 · Higher priority
                      </span>

                      <span>
                        <i className="legend-dot p2" /> P2 · Next priority
                      </span>
                    </div>
                  </div>

                  {/* Grounded explanation */}

                  <div className="panel explanation-panel">
                    <div className="explanation-icon">✳</div>

                    <div className="eyebrow">
                      05 / GROUNDED EXPLANATION
                    </div>

                    {explanation ? (
                      <>
                        <h3>Why {explanation.skill}?</h3>

                        <p>{explanation.why_it_matters}</p>

                        <div className="evidence-note">
                          <span className="evidence-dot" />

                          <div>
                            <strong>Evidence-led insight</strong>

                            <span>
                              Provider: {analysis.grounded_explanation?.provider}
                              {" · "}
                              {analysis.grounded_explanation?.evidence_count}{" "}
                              evidence records
                            </span>
                          </div>
                        </div>

                        {explanation.employer_expectations.length > 0 && (
                          <div className="explanation-detail">
                            <strong>Employer expectations</strong>

                            {explanation.employer_expectations.map(
                              (item, index) => (
                                <p key={index}>
                                  <strong>{item.expectation}</strong>
                                  {" — "}
                                  {item.explanation}
                                </p>
                              ),
                            )}
                          </div>
                        )}

                        {explanation.learning_direction.length > 0 && (
                          <div className="explanation-detail">
                            <strong>Suggested learning direction</strong>

                            {explanation.learning_direction.map(
                              (item, index) => (
                                <p key={index}>
                                  <strong>{item.topic}</strong>
                                  {" — "}
                                  {item.reason}
                                </p>
                              ),
                            )}
                          </div>
                        )}

                        {explanation.evidence_summary.length > 0 && (
                          <div className="explanation-detail">
                            <strong>Evidence references</strong>

                            {explanation.evidence_summary.map((item) => (
                              <p key={item.evidence_id}>
                                {item.evidence_id}: {item.relevance}
                              </p>
                            ))}
                          </div>
                        )}

                        <span className="explanation-disclaimer">
                          Generated from retrieved job-posting evidence.
                        </span>
                      </>
                    ) : analysis.explanation_status === "not_required" ? (
                      <h3>Explanation not required</h3>
                    ) : (
                      <>
                        <h3>Explanation unavailable</h3>

                        <p>
                          The market analysis and learning roadmap were
                          returned, but SENKU could not generate a grounded
                          explanation for this request.
                        </p>

                        <div className="evidence-note">
                          <span className="evidence-dot" />

                          <div>
                            <strong>
                              {analysis.explanation_status.replaceAll(
                                "_",
                                " ",
                              )}
                            </strong>

                            <span>
                              You can still use the market demand and
                              roadmap results.
                            </span>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </section>

              {/* Backend limitations */}

              <section className="panel demand-panel">
                <div className="panel-heading">
                  <div>
                    <h3>Analysis limitations</h3>
                    <p>Important context for interpreting these results.</p>
                  </div>
                </div>

                <ul className="limitations-list">
                  {analysis.limitations.map((limitation, index) => (
                    <li key={index}>{limitation}</li>
                  ))}
                </ul>
              </section>

              <div className="page-footer">
                <span>© 2026 SENKU</span>
                <span>
                  Understand the market. Close the gap. Move forward.
                </span>
              </div>
            </>
          )}

          {!analysis && !loading && !error && (
            <section className="panel demand-panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">READY WHEN YOU ARE</div>
                  <h3>Your analysis will appear here</h3>
                  <p>
                    Select your skills and target role, then click Analyze
                    my profile to retrieve real market intelligence.
                  </p>
                </div>
              </div>
            </section>
          )}

          {error && !analysis && (
            <section className="panel demand-panel">
              <h3>Analysis could not be completed</h3>
              <p>{error}</p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
