export type OutletType =
  | 'General Trade'
  | 'Mobile Specialist'
  | 'Premium Reseller'
  | 'Multi-Yard';

export type GpsStatus = 'captured' | 'unavailable' | 'denied';

export type VisitOutcomeStatus = 'in_progress' | 'completed' | 'cancelled';

export type AssignmentSource =
  | 'territory_confirmed'
  | 'territory_only_no_visits'
  | 'inferred_multi_bdm'
  | 'inferred_conflict'
  | 'manual_override';

export type PriorityTier = 'High' | 'Medium' | 'Standard';

export interface Bdm {
  bdm_code: string;
  name: string;
  territory: string;
  phone_clean: string | null;
  phone_raw: string | null;
  joined_date: string;
  daily_visit_target?: number;
}

export interface BillingMonthRow {
  month: string;
  units: number;
  value: number;
}

export interface OutletSummary {
  outlet_code: string;
  outlet_name: string;
  outlet_name_raw: string | null;
  type: OutletType;
  town_normalized: string;
  town_raw: string;
  territory_bdm_code: string;
  assigned_bdm_code: string;
  assigned_bdm_name: string;
  historical_top_bdm_code: string | null;
  historical_top_bdm_name: string | null;
  historical_top_bdm_share: number | null;
  historical_bdm_count: number;
  assignment_source: AssignmentSource;
  assignment_needs_review: boolean;
  owner_name: string;
  phone_clean: string | null;
  phone_raw: string | null;
  onboarded_date: string;
  credit_days: number | null;
  credit_days_raw: string | null;
  latitude: number | null;
  longitude: number | null;
  status_normalized: string;
  status_raw: string | null;
  is_possible_duplicate: boolean;
  has_shared_gps: boolean;
  duplicate_group_codes: string[];
  duplicate_notes: string | null;
  // Computed billing fields
  total_units_6m: number;
  total_value_6m: number;
  active_months_6m: number;
  latest_month: string | null;
  latest_month_value: number;
  latest_month_units: number;
  july_value: number;
  june_value: number;
  may_value: number;
  billing_bucket: 'All 6 Months' | 'Active Recent' | 'Stopped Billing' | 'Dropped in Jul' | 'No Billing Recorded';
  status_mismatch: boolean;
  // Computed visit fields
  hist_visit_count: number;
  last_hist_visit_date: string | null;
  last_hist_visit_remark: string | null;
  new_visit_count: number;
  last_new_visit_at: string | null;
  last_any_visit_date: string | null;
  open_action_items: number;
  // Rule-based priority
  priority_tier: PriorityTier;
  priority_score: number;
  priority_reasons: string[];
}

export interface OutletDetail {
  outlet: OutletSummary;
  billing: BillingMonthRow[];
  historical_visits: HistoricalVisit[];
  new_visits: FieldVisit[];
  action_items: ActionItem[];
  bdm_visit_breakdown: {
    bdm_code: string;
    bdm_name: string;
    territory: string;
    visit_count: number;
    share_pct: number;
  }[];
  related_outlets: {
    outlet_code: string;
    outlet_name: string;
    town_normalized: string;
    owner_name: string;
    relation: string;
    total_value_6m: number;
  }[];
}

export interface HistoricalVisit {
  visit_id: string;
  bdm_code: string;
  bdm_name: string;
  outlet_code: string;
  outlet_name: string;
  visit_date: string;
  visit_date_raw: string;
  check_in_time: string | null;
  duration_mins: number | null;
  purpose_normalized: string;
  purpose_raw: string | null;
  remarks: string | null;
  is_cross_territory: boolean;
  is_suspicious_time: boolean;
  has_remark_duration_conflict: boolean;
  is_duplicate_same_day: boolean;
  has_timestamp_collision: boolean;
}

export interface ChecklistTemplateItem {
  id: number;
  outlet_type: OutletType;
  item_order: number;
  label: string;
  helper_text: string | null;
  is_active: boolean;
}

export interface VisitChecklistResponse {
  id: number;
  visit_id: number;
  template_item_id: number | null;
  item_order: number;
  label_snapshot: string;
  checked: boolean;
  remark: string;
}

export interface ActionItem {
  id: number;
  visit_id: number | null;
  outlet_code: string;
  outlet_name: string;
  town_normalized: string;
  assigned_bdm_code: string;
  assigned_bdm_name: string;
  description: string;
  due_date: string | null;
  status: 'open' | 'done';
  created_at: string;
  completed_at: string | null;
}

export interface FieldVisit {
  id: number;
  bdm_code: string;
  bdm_name: string;
  outlet_code: string;
  outlet_name: string;
  outlet_type: OutletType;
  town_normalized: string;
  purpose: string;
  check_in_at: string;
  check_out_at: string | null;
  duration_mins: number | null;
  gps_status: GpsStatus;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_accuracy_m: number | null;
  distance_to_outlet_m: number | null;
  gps_note: string | null;
  sales_discussion: string;
  issues_noted: string;
  payment_discussion: string;
  next_order_plan: string;
  notes: string;
  outcome_status: VisitOutcomeStatus;
  created_at: string;
  updated_at: string;
  checklist_total?: number;
  checklist_checked?: number;
  checklist?: VisitChecklistResponse[];
  action_items?: ActionItem[];
  has_shared_gps?: boolean;
}

export interface ManagementSummary {
  filters_applied?: {
    bdm?: string;
    type?: string;
  };
  totals: {
    total_outlets: number;
    total_bdms: number;
    total_units_6m: number;
    total_value_6m: number;
    avg_monthly_value: number;
    active_outlets_feb: number;
    active_outlets_jul: number;
    retention_vs_feb_pct: number | null;
    ever_billed_count: number;
    all_6_months_count: number;
    active_recent_count: number;
    dropped_in_jul_count: number;
    stopped_billing_count: number;
    stopped_billing_value_6m: number;
    dropped_in_jul_value_jun: number;
    declining_3m_count: number;
    never_billed_count: number;
    high_priority_count: number;
    historical_visits_total: number;
    new_visits_total: number;
    new_visits_completed: number;
    new_visits_gps_captured: number;
    open_action_items: number;
    possible_duplicates: number;
    shared_gps_outlets: number;
    assignments_needing_review: number;
    never_visited_outlets: number;
  };
  monthly_trend: {
    month: string;
    active_outlets: number;
    units: number;
    value: number;
    avg_value_per_outlet: number;
    mom_value_pct: number | null;
    mom_outlet_pct: number | null;
  }[];
  bdm_performance: {
    bdm_code: string;
    name: string;
    territory: string;
    assigned_outlets: number;
    active_feb: number;
    active_jul: number;
    ever_billed: number;
    all_6_months: number;
    active_recent: number;
    dropped_in_jul: number;
    stopped_billing: number;
    stopped_billing_value_6m: number;
    never_billed: number;
    retention_vs_feb_pct: number | null;
    high_priority: number;
    total_value_6m: number;
    hist_visits: number;
    hist_cross_territory: number;
    hist_anomalies: number;
    new_visits_total: number;
    new_visits_in_progress: number;
    new_visits_completed: number;
    new_visits_gps_captured: number;
    open_action_items: number;
  }[];
  type_breakdown: {
    type: OutletType;
    outlet_count: number;
    active_jul: number;
    total_value_6m: number;
  }[];
  priority_watchlist: OutletSummary[];
}
