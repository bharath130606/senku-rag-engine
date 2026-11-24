// Synthetic examples of the unified response for browser tests and visual review.
const cohort = { target_role_family: "AI_ML", target_seniority: "Associate" };
const current = ["Python", "PostgreSQL", "PyTorch", "Git", "Docker"];
const sample = [
  ["Python", 96],
  ["SQL", 84],
  ["Docker", 72],
  ["ML pipelines", 60],
  ["Kubernetes", 48],
  ["Model monitoring", 42],
  ["MLflow", 36],
];
const skills = sample.map(([normalized_skill, job_demand]) => ({
  normalized_skill,
  job_demand,
  total_postings: 120,
  demand_percentage: (job_demand / 120) * 100,
  classification: normalized_skill === "Model monitoring" ? "TECHNICAL_CONCEPT" : "TECHNICAL_SKILL",
}));
const matched = ["Python", "PyTorch", "Git", "Docker"];
const gaps = skills.map((skill) => ({
  ...skill,
  student_status: matched.includes(skill.normalized_skill) ? "ALREADY_HAVE" : "MISSING",
}));
const unmatched = [{ input_skill: "PostgreSQL", match_status: "UNMATCHED" }];
const roadmap = gaps
  .filter((s) => s.student_status === "MISSING")
  .map((s, index) => ({
    skill: s.normalized_skill,
    status: "NOT_STARTED",
    priority: index < 3 ? "P1" : "P2",
    sequence: index + 1,
    job_demand: s.job_demand,
    classification: s.classification,
    total_postings: s.total_postings,
    demand_percentage: s.demand_percentage,
  }));
export const generated = {
  status: "success",
  explanation_status: "generated",
  student: {
    student_id: null,
    current_skills: current,
    matched_skills: matched.map((skill) => ({
      input_skill: skill,
      normalized_skill: skill,
      classification: "TECHNICAL_SKILL",
      match_status: "MATCHED",
    })),
    unmatched_skills: unmatched,
  },
  target_role: { family: "AI_ML", seniority: "Associate" },
  market_demand: { ...cohort, total_postings: 120, skills },
  skill_gap_analysis: { student_skills: matched, skills: gaps, unmatched_skills: unmatched },
  roadmap: {
    ...cohort,
    roadmap_version: 1,
    student_skills: matched,
    selection_rule: "Top five missing skills ranked by distinct job demand.",
    total_selected_gaps: roadmap.length,
    items: roadmap,
  },
  grounded_explanation: {
    skill: "SQL",
    provider: "Test provider",
    evidence_count: 1,
    explanation: {
      skill: "SQL",
      target_role: "AI_ML",
      target_seniority: "Associate",
      demand_summary: { job_demand: 84, total_postings: 120, demand_percentage: 70 },
      why_it_matters: "SQL connects model development with the data used to evaluate it.",
      employer_expectations: [
        {
          expectation: "Prepare training data.",
          explanation: "The posting describes joining event and feature tables.",
          evidence_ids: ["E1"],
        },
      ],
      learning_direction: [
        {
          topic: "Practice joins.",
          reason: "Use joins to assemble a training dataset.",
          evidence_ids: ["E1"],
        },
      ],
      evidence_summary: [
        {
          evidence_id: "E1",
          relevance: "The role includes extracting features from relational data.",
        },
      ],
      limitations: ["The retrieved evidence covers one posting."],
    },
  },
  limitations: ["Demand describes the selected role and seniority cohort."],
};
export const unavailable = {
  ...generated,
  status: "partial_success",
  explanation_status: "unavailable",
  grounded_explanation: null,
};
export const notRequired = {
  ...generated,
  explanation_status: "not_required",
  grounded_explanation: null,
  market_demand: {
    ...generated.market_demand,
    skills: skills.filter((s) => matched.includes(s.normalized_skill)),
  },
  skill_gap_analysis: {
    ...generated.skill_gap_analysis,
    skills: gaps.filter((s) => s.student_status === "ALREADY_HAVE"),
  },
  roadmap: { ...generated.roadmap, total_selected_gaps: 0, items: [] },
};
