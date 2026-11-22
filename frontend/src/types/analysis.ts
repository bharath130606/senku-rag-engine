
// --------------------------------------------------
// SENKU API request types
// Matches app/schemas/student.py
// --------------------------------------------------

export type RoleFamily =
  | "SOFTWARE"
  | "DATA"
  | "AI_ML"
  | "CLOUD"
  | "SECURITY"
  | "QA"
  | "ARCHITECTURE";

export type SeniorityLevel = "Associate" | "Mid senior";

export interface AnalysisRequest {
  student_id?: string | null;
  current_skills: string[];
  target_role_family: RoleFamily;
  target_seniority?: SeniorityLevel;
}

// --------------------------------------------------
// Shared response types
// Matches app/schemas/analysis.py
// --------------------------------------------------

export type SkillClassification =
  | "TECHNICAL_SKILL"
  | "TECHNICAL_CONCEPT";

export interface TargetRoleResponse {
  family: RoleFamily;
  seniority: SeniorityLevel;
}

export interface UnmatchedSkillResponse {
  input_skill: string;
  match_status: "UNMATCHED";
}

// --------------------------------------------------
// Student profile
// --------------------------------------------------

export interface MatchedSkillResponse {
  input_skill: string;
  normalized_skill: string;
  classification: SkillClassification;
  match_status: "MATCHED";
}

export interface StudentProfileResponse {
  student_id: string | null;
  current_skills: string[];
  matched_skills: MatchedSkillResponse[];
  unmatched_skills: UnmatchedSkillResponse[];
}

// --------------------------------------------------
// Market demand
// --------------------------------------------------

export interface DemandSkillResponse {
  normalized_skill: string;
  classification: SkillClassification;
  job_demand: number;
  total_postings: number;
  demand_percentage: number;
}

export interface MarketDemandResponse {
  target_role_family: RoleFamily;
  target_seniority: SeniorityLevel;
  total_postings: number;
  skills: DemandSkillResponse[];
}

// --------------------------------------------------
// Skill-gap analysis
// --------------------------------------------------

export interface SkillGapItemResponse {
  normalized_skill: string;
  classification: SkillClassification;
  job_demand: number;
  total_postings: number;
  demand_percentage: number;
  student_status: "ALREADY_HAVE" | "MISSING";
}

export interface SkillGapAnalysisResponse {
  student_skills: string[];
  skills: SkillGapItemResponse[];
  unmatched_skills: UnmatchedSkillResponse[];
}

// --------------------------------------------------
// Learning roadmap
// --------------------------------------------------

export interface RoadmapItemResponse {
  skill: string;
  status: "NOT_STARTED";
  priority: "P1" | "P2";
  sequence: number;
  job_demand: number;
  classification: SkillClassification;
  total_postings: number;
  demand_percentage: number;
}

export interface RoadmapResponse {
  roadmap_version: number;
  target_role_family: RoleFamily;
  target_seniority: SeniorityLevel;
  student_skills: string[];
  selection_rule: string;
  total_selected_gaps: number;
  items: RoadmapItemResponse[];
}

// --------------------------------------------------
// Grounded explanation
// --------------------------------------------------

export interface ExplanationDemandResponse {
  job_demand: number;
  total_postings: number;
  demand_percentage: number;
}

export interface EmployerExpectationResponse {
  expectation: string;
  explanation: string;
  evidence_ids: string[];
}

export interface LearningDirectionResponse {
  topic: string;
  reason: string;
  evidence_ids: string[];
}

export interface EvidenceSummaryResponse {
  evidence_id: string;
  relevance: string;
}

export interface GroundedExplanationContentResponse {
  skill: string;
  target_role: string;
  target_seniority: string;
  demand_summary: ExplanationDemandResponse;
  why_it_matters: string;
  employer_expectations: EmployerExpectationResponse[];
  learning_direction: LearningDirectionResponse[];
  evidence_summary: EvidenceSummaryResponse[];
  limitations: string[];
}

export interface GroundedExplanationResponse {
  skill: string;
  provider: string;
  evidence_count: number;
  explanation: GroundedExplanationContentResponse;
}

// --------------------------------------------------
// Complete analysis response
// --------------------------------------------------

export interface AnalysisResponse {
  status: "success" | "partial_success";

  student: StudentProfileResponse;
  target_role: TargetRoleResponse;

  market_demand: MarketDemandResponse;
  skill_gap_analysis: SkillGapAnalysisResponse;
  roadmap: RoadmapResponse;

  grounded_explanation: GroundedExplanationResponse | null;

  explanation_status:
    | "generated"
    | "unavailable"
    | "not_required";

  limitations: string[];
}
