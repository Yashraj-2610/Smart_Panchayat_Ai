export type Role = "Family Head" | "Sarpanch" | "Panchayat Admin" | "System Admin";

export interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: Role;
  phone_number?: string | null;
  preferred_language: string;
  is_active: boolean;
  created_at: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export type IssueStatus = "Submitted" | "Under Review" | "In Progress" | "Resolved" | "Rejected";
export type IssuePriority = "Low" | "Medium" | "High" | "Critical";
export type IssueCategory =
  | "Water"
  | "Sanitation"
  | "Road & Infrastructure"
  | "Health"
  | "Education"
  | "Agriculture"
  | "Electricity"
  | "Other";

export interface Household {
  id: number;
  household_id: string;
  head_name: string;
  head_age: number;
  head_gender: string;
  contact_number: string;
  address: string;
  ward_id: number;
  household_type: "APL" | "BPL" | "Antodaya";
  total_members: number;
  created_at: string;
}

export interface HouseholdRow {
  id: number;
  household_id: string;
  head_name: string;
  head_age: number;
  head_gender: string;
  head_occupation?: string | null;
  address: string;
  ward_id: number;
  ward_number: number | null;
  ward_name: string | null;
  household_type: string;
  total_members: number;
  contact_masked?: string;
  open_issues: number;
  created_at: string;
}

export interface Member {
  id: number;
  household_id: number;
  full_name: string;
  age: number;
  gender: string;
  relation_to_head: string;
  education_level?: string | null;
  occupation?: string | null;
  is_employed?: boolean;
  is_student?: boolean;
  has_health_issues?: boolean;
  created_at: string;
}

export interface Issue {
  id: number;
  issue_id: string;
  household_id: number;
  household_code: string | null;
  household_head: string | null;
  ward_id: number | null;
  ward_number: number | null;
  ward_name: string | null;
  category: IssueCategory;
  title: string;
  description: string;
  status: IssueStatus;
  priority: IssuePriority;
  affected_count: number;
  language: string;
  assigned_to: string | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  timeline?: TimelineEntry[];
  recommendation?: Recommendation | null;
}

export interface TimelineEntry {
  id: number;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  actor_role: string | null;
  created_at: string;
}

export interface Ward {
  id: number;
  ward_number: number;
  ward_name: string;
  population: number;
  total_households: number;
}

export interface WardAnalytics {
  ward_id: number;
  ward_number: number;
  ward_name: string;
  population: number;
  households: number;
  issues_count: number;
  high_priority_issues: number;
}

export interface PopulationSummary {
  total_households: number;
  total_population: number;
  male_population: number;
  female_population: number;
  other_population: number;
  children: number;
  adults: number;
  senior_citizens: number;
  avg_household_size: number;
  literacy_rate: number;
  employment_rate: number;
  bpl_households: number;
  apl_households: number;
  antodaya_households: number;
}

export interface IssueStatistics {
  total_issues: number;
  resolved_issues: number;
  in_progress_issues: number;
  pending_issues: number;
  by_category: Record<string, number>;
  by_priority: Record<string, number>;
}

export interface DashboardOverview {
  village_name: string;
  district: string;
  state: string;
  population_summary: PopulationSummary;
  issue_statistics: IssueStatistics;
  ward_summary: WardAnalytics[];
  last_updated: string;
}

export interface Recommendation {
  id: number;
  recommendation_id: string;
  issue_id: number;
  issue_code?: string | null;
  issue_title?: string | null;
  category?: string | null;
  issue_status?: string | null;
  ward_id?: number | null;
  ward_number?: number | null;
  priority_score: number;
  recommendation_text: string;
  evidence: Record<string, unknown> | null;
  affected_households?: number | null;
  affected_wards?: number[] | null;
  suggested_schemes?: string[];
  estimated_cost?: number | null;
  estimated_timeline?: string | null;
  status: string;
  created_at: string;
}

export interface Scheme {
  id: number;
  scheme_id: string;
  name: string;
  name_hindi?: string | null;
  name_marathi?: string | null;
  category: string;
  level: string;
  description: string;
  eligibility_criteria?: string | null;
  benefits?: string | null;
  application_process?: string | null;
  official_link?: string | null;
}

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  issue_db_id: number;
  issue_id: string;
  created_at: string | null;
}

export interface AuditEvent {
  id: number;
  action: string;
  actor_id: number;
  actor_role: string | null;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  timestamp: string | null;
}

export interface ActivityFeed {
  audit_events: AuditEvent[];
  recent_issues: Issue[];
}

export interface AgentResult {
  agent_name: string;
  domain: string;
  severity: string;
  affected_count: number;
  issues_found: { issue: string; description?: string; impact?: string }[];
  evidence: Record<string, unknown>;
  recommendations: string[];
  recommendations_with_schemes?: {
    recommendation: string;
    suggested_schemes: { scheme_id: string; name: string; relevance_score: number }[];
    estimated_cost: string;
    timeline: string;
  }[];
  confidence_score: number;
  error?: string;
}

export interface AnalysisResult {
  analysis_type: string;
  agent_results: AgentResult[];
  priority_analysis: {
    scored_issues: {
      domain: string;
      severity: string;
      affected_count: number;
      priority_score: number;
      issues_count: number;
      agent_name: string;
    }[];
    top_priority_domain: string | null;
  };
  priority_recommendations: string[];
  summary: string;
  analysis_metadata: {
    total_agents: number;
    successful_agents: number;
    confidence_avg: number;
    domains_analyzed: string[];
  };
}

export interface ReportSummary {
  report_title: string;
  generated_on: string;
  village: string;
  population_statistics: PopulationSummary;
  issue_statistics: IssueStatistics;
  ai_recommendations: {
    total_recommendations: number;
    high_priority_count: number;
    recommendations: Recommendation[];
  };
  executive_summary: string;
}

export interface Meeting {
  id: number;
  title: string;
  meeting_date: string;
  status: string;
  agenda: string[];
  decisions: string | null;
  action_items: { title: string; owner?: string; status?: string }[];
  created_at: string;
  updated_at: string;
}

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  preferred_language: string;
  created_at: string;
  last_login: string | null;
}
