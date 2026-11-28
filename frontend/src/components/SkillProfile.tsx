import { useRef, useState, type FormEvent, type ReactNode } from "react";
import type { AnalysisRequest, RoleFamily, SeniorityLevel } from "../types/analysis";
import { normalize } from "../types/syllabus";
import { Icon } from "./Icon";
import { roleLabels } from "./roleLabels";
import "../analysis.css";

export type ProfileDraft = { skills: string[]; skillInput: string; role: RoleFamily; seniority: SeniorityLevel };

type Props = {
  profile: ProfileDraft;
  update: (changes: Partial<ProfileDraft>) => void;
  loading: boolean;
  retry: boolean;
  children: ReactNode;
  onProfileChange: () => void;
  onAnalyze: (request: AnalysisRequest) => void;
};

export function SkillProfile({ profile, update, loading, retry, children, onAnalyze, onProfileChange }: Props) {
  const { skills, skillInput, role, seniority } = profile;
  const [validation, setValidation] = useState("");

  const input = useRef<HTMLInputElement>(null);

  function commitSkill() {
    const next = skillInput.trim();
    if (!next) return skills;
    update({ skillInput: "" });
    setValidation("");
    if (skills.some((skill) => normalize(skill) === normalize(next))) return skills;
    const updated = [...skills, next];
    update({ skills: updated });
    onProfileChange();
    return updated;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const submittedSkills = commitSkill();
    if (!submittedSkills.length) {
      setValidation("Add at least one skill to analyze your profile.");
      input.current?.focus();
      return;
    }
    onAnalyze({
      current_skills: submittedSkills,
      target_role_family: role,
      target_seniority: seniority,
    });
  }

  return (
    <section className="analysis-panel profile" id="profile" aria-labelledby="profile-title" tabIndex={-1}>
      <div className="analysis-heading">
        <span className="analysis-heading-icon"><Icon name="profile" /></span>
        <h2 id="profile-title">Profile console</h2>
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={loading}>
          <legend className="sr-only">Your target and current skills</legend>
          <div className="profile-controls">
            <div className="target-field">
              <label htmlFor="role">Target role family</label>
              <div className="select-wrap">
                <select
                  id="role"
                  value={role}
                  onChange={(event) => {
                    update({ role: event.target.value as RoleFamily });
                    onProfileChange();
                  }}
                >
                  {Object.entries(roleLabels).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <Icon name="down" />
              </div>
            </div>
            <div className="target-field">
              <label htmlFor="seniority">Target seniority</label>
              <div className="select-wrap">
                <select
                  id="seniority"
                  value={seniority}
                  onChange={(event) => {
                    update({ seniority: event.target.value as SeniorityLevel });
                    onProfileChange();
                  }}
                >
                  <option>Associate</option>
                  <option>Mid senior</option>
                </select>
                <Icon name="down" />
              </div>
            </div>
            <div className="skill-entry-field">
              <label htmlFor="skill-entry">Current skills</label>
              <div className="skill-entry-row">
                <input
                  ref={input}
                  id="skill-entry"
                  value={skillInput}
                  placeholder="Add a skill…"
                  aria-invalid={validation ? true : undefined}
                  aria-describedby={validation ? "skill-error" : undefined}
                  onChange={(event) => update({ skillInput: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      commitSkill();
                    }
                  }}
                />
                <button type="button" className="add-skill" aria-label="Add skill" title="Add skill" onClick={commitSkill}>
                  <Icon name="plus" />
                </button>
              </div>
            </div>
            {skills.length > 0 && (
              <ul className="declared-skills" aria-label="Current skills">
                {skills.map((skill) => (
                  <li key={skill}>
                    <span>{skill}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${skill}`}
                      onClick={() => {
                        update({ skills: skills.filter((s) => s !== skill) });
                        onProfileChange();
                      }}
                    >
                      <Icon name="close" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="submit" className="analyze-button">
              {loading ? "Analyzing profile…" : retry ? "Retry analysis" : "Analyze skills"}
              {loading ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow" />}
            </button>
          </div>
          {validation && <p className="skill-validation" id="skill-error" role="alert">{validation}</p>}
        </fieldset>
        {children}
      </form>
    </section>
  );
}
