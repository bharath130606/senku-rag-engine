import { useRef, useState, type FormEvent, type ReactNode } from "react";
import type { AnalysisRequest, RoleFamily, SeniorityLevel } from "../types/analysis";
import { Icon } from "./Icon";
import { roleLabels } from "./roleLabels";

type Props = {
  loading: boolean;
  retry: boolean;
  children: ReactNode;
  onProfileChange: () => void;
  onAnalyze: (request: AnalysisRequest) => void;
};

export function SkillProfile({ loading, retry, children, onAnalyze, onProfileChange }: Props) {
  const [skills, setSkills] = useState(["Python", "PostgreSQL", "PyTorch", "Git", "Docker"]);
  const [skillInput, setSkillInput] = useState("");
  const [role, setRole] = useState<RoleFamily>("AI_ML");
  const [seniority, setSeniority] = useState<SeniorityLevel>("Associate");
  const [validation, setValidation] = useState("");

  const input = useRef<HTMLInputElement>(null);

  function commitSkill() {
    const next = skillInput.trim();
    if (!next) return skills;
    setSkillInput("");
    setValidation("");
    if (skills.some((skill) => skill.toLowerCase() === next.toLowerCase())) return skills;
    const updated = [...skills, next];
    setSkills(updated);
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
    <section className="panel profile" id="profile" aria-labelledby="profile-title">
      <div className="panel-title">
        <Icon name="profile" />
        <h2 id="profile-title">Skill profile</h2>
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={loading}>
          <legend className="sr-only">Your target and current skills</legend>
          <label htmlFor="role">Target role family</label>
          <div className="select-wrap">
            <select
              id="role"
              value={role}
              onChange={(e) => {
                setRole(e.target.value as RoleFamily);
                onProfileChange();
              }}
            >
              {Object.entries(roleLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <Icon name="down" />
          </div>
          <label htmlFor="seniority">Target seniority</label>
          <div className="select-wrap">
            <select
              id="seniority"
              value={seniority}
              onChange={(e) => {
                setSeniority(e.target.value as SeniorityLevel);
                onProfileChange();
              }}
            >
              <option>Associate</option>
              <option>Mid senior</option>
            </select>
            <Icon name="down" />
          </div>
          <div className="skills-group">
            <label htmlFor="skill-entry">Current skills</label>
            <div className="entry-row">
              <input
                ref={input}
                id="skill-entry"
                value={skillInput}
                placeholder="Add a skill…"
                aria-invalid={validation ? true : undefined}
                aria-describedby={validation ? "skill-error" : undefined}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    commitSkill();
                  }
                }}
              />
              <button className="add" type="button" aria-label="Add skill" onClick={commitSkill}>
                <Icon name="plus" />
              </button>
            </div>
            {validation && (
              <p className="warning" id="skill-error" role="alert">
                {validation}
              </p>
            )}
            {skills.length > 0 && (
              <ul className="chips declared" aria-label="Current skills">
                {skills.map((skill) => (
                  <li key={skill}>
                    {skill}
                    <button
                      type="button"
                      aria-label={`Remove ${skill}`}
                      onClick={() => {
                        setSkills(skills.filter((s) => s !== skill));
                        onProfileChange();
                      }}
                    >
                      <Icon name="close" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="submit" className="primary">
            {loading ? "Analyzing profile…" : retry ? "Retry analysis" : "Analyze my profile"}
            {loading ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow" />}
          </button>
        </fieldset>
        {children}
      </form>
    </section>
  );
}
