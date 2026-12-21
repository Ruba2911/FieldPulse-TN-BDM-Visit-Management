import type Database from 'better-sqlite3';
import type {
  AssignmentSource,
  ManagementSummary,
  OutletSummary,
  OutletType,
  PriorityTier,
} from '../src/shared/types.ts';

const DATASET_REFERENCE_DATE = '2026-07-31';

function daysBetween(isoStart: string, isoEnd: string): number {
  const start = new Date(isoStart).getTime();
  const end = new Date(isoEnd).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return 999;
  return Math.max(0, Math.floor((end - start) / (1000 * 60 * 60 * 24)));
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

interface RawOutletRow {
  outlet_code: string;
  outlet_name: string;
  outlet_name_raw: string | null;
  type: OutletType;
  town_normalized: string;
  town_raw: string;
  territory_bdm_code: string;
  assigned_bdm_code: string;
  historical_top_bdm_code: string | null;
  historical_top_bdm_share: number | null;
  historical_bdm_count: number;
  assignment_source: AssignmentSource;
  assignment_needs_review: number;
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
  is_possible_duplicate: number;
  has_shared_gps: number;
  duplicate_group_codes: string | null;
  duplicate_notes: string | null;
}

export function computeAllOutlets(db: Database.Database): OutletSummary[] {
  const bdmRows = db.prepare('SELECT bdm_code, name FROM bdms').all() as { bdm_code: string; name: string }[];
  const bdmNames = new Map(bdmRows.map((b) => [b.bdm_code, b.name]));

  const outlets = db.prepare('SELECT * FROM outlets ORDER BY outlet_code').all() as RawOutletRow[];

  const billingRows = db.prepare('SELECT outlet_code, month, units, value FROM monthly_billing').all() as {
    outlet_code: string;
    month: string;
    units: number;
    value: number;
  }[];
  const billingByOutlet = new Map<string, Map<string, { units: number; value: number }>>();
  for (const r of billingRows) {
    if (!billingByOutlet.has(r.outlet_code)) {
      billingByOutlet.set(r.outlet_code, new Map());
    }
    billingByOutlet.get(r.outlet_code)!.set(r.month, { units: r.units, value: r.value });
  }

  const histAggRows = db.prepare(`
    SELECT
      outlet_code,
      COUNT(*) as cnt,
      MAX(visit_date) as last_date
    FROM historical_visits
    GROUP BY outlet_code
  `).all() as { outlet_code: string; cnt: number; last_date: string | null }[];
  const histByOutlet = new Map(histAggRows.map((r) => [r.outlet_code, r]));

  const lastRemarksRows = db.prepare(`
    SELECT hv.outlet_code, hv.remarks
    FROM historical_visits hv
    INNER JOIN (
      SELECT outlet_code, MAX(visit_date || '|' || COALESCE(check_in_time, '') || '|' || visit_id) as max_key
      FROM historical_visits
      GROUP BY outlet_code
    ) latest
      ON hv.outlet_code = latest.outlet_code
      AND (hv.visit_date || '|' || COALESCE(hv.check_in_time, '') || '|' || hv.visit_id) = latest.max_key
  `).all() as { outlet_code: string; remarks: string | null }[];
  const lastRemarkByOutlet = new Map(lastRemarksRows.map((r) => [r.outlet_code, r.remarks]));

  const newVisitsAgg = db.prepare(`
    SELECT
      outlet_code,
      COUNT(*) as cnt,
      MAX(check_in_at) as last_at
    FROM visits
    WHERE outcome_status = 'completed'
    GROUP BY outlet_code
  `).all() as { outlet_code: string; cnt: number; last_at: string | null }[];
  const newVisitByOutlet = new Map(newVisitsAgg.map((r) => [r.outlet_code, r]));

  const openActionsAgg = db.prepare(`
    SELECT outlet_code, COUNT(*) as cnt
    FROM visit_action_items
    WHERE status = 'open'
    GROUP BY outlet_code
  `).all() as { outlet_code: string; cnt: number }[];
  const openActionByOutlet = new Map(openActionsAgg.map((r) => [r.outlet_code, r.cnt]));

  // Find top 20% threshold among billed outlets
  const billedTotals = outlets
    .map((o) => {
      const m = billingByOutlet.get(o.outlet_code);
      if (!m) return 0;
      let sum = 0;
      for (const v of m.values()) sum += v.value;
      return sum;
    })
    .filter((v) => v > 0)
    .sort((a, b) => b - a);
  const highValueThreshold = billedTotals.length > 0 ? billedTotals[Math.floor(billedTotals.length * 0.2)] : 0;

  const summaries: OutletSummary[] = outlets.map((o) => {
    const m = billingByOutlet.get(o.outlet_code);
    let totalUnits = 0;
    let totalValue = 0;
    let activeMonths = 0;
    let latestMonth: string | null = null;
    let latestValue = 0;
    let latestUnits = 0;

    if (m) {
      const sortedMonths = Array.from(m.keys()).sort();
      for (const mo of sortedMonths) {
        const entry = m.get(mo)!;
        totalUnits += entry.units;
        totalValue += entry.value;
        if (entry.value > 0) {
          activeMonths += 1;
          latestMonth = mo;
          latestValue = entry.value;
          latestUnits = entry.units;
        }
      }
    }

    const getVal = (mo: string) => m?.get(mo)?.value ?? 0;
    const feb = getVal('2026-02');
    const mar = getVal('2026-03');
    const apr = getVal('2026-04');
    const may = getVal('2026-05');
    const jun = getVal('2026-06');
    const jul = getVal('2026-07');

    const billedEarly = feb > 0 || mar > 0 || apr > 0;
    const stoppedSinceMay = billedEarly && jun === 0 && jul === 0;
    const droppedInJul = jun > 0 && jul === 0;
    const declining3m = may > jun && jun > jul && may > 0;

    let billingBucket: OutletSummary['billing_bucket'] = 'No Billing Recorded';
    if (activeMonths === 6) billingBucket = 'All 6 Months';
    else if (stoppedSinceMay) billingBucket = 'Stopped Billing';
    else if (droppedInJul) billingBucket = 'Dropped in Jul';
    else if (jul > 0 || activeMonths > 0) billingBucket = 'Active Recent';

    const statusMismatch =
      (o.status_normalized === 'Active' && totalValue === 0) ||
      ((o.status_normalized === 'Dormant' || o.status_normalized === 'Inactive' || o.status_normalized === 'Hold') && jul > 0);

    const hist = histByOutlet.get(o.outlet_code);
    const nv = newVisitByOutlet.get(o.outlet_code);
    const openActions = openActionByOutlet.get(o.outlet_code) ?? 0;
    const lastNewDate = nv?.last_at ? nv.last_at.slice(0, 10) : null;
    const lastHistDate = hist?.last_date ?? null;
    const lastAnyDate = lastNewDate && (!lastHistDate || lastNewDate > lastHistDate)
      ? lastNewDate
      : lastHistDate;

    // Transparent rule-based priority scoring
    let score = 0;
    const reasons: string[] = [];

    if (stoppedSinceMay) {
      score += 50;
      reasons.push('Stopped billing after Apr 2026');
    } else if (droppedInJul) {
      score += 42;
      reasons.push('Billed in Jun 2026, dropped in Jul 2026');
    }

    if (declining3m && !stoppedSinceMay) {
      score += may >= 500000 ? 35 : 22;
      reasons.push('3-month declining sales (May → Jul)');
    }

    if (openActions > 0) {
      score += 28;
      reasons.push(`${openActions} open action item${openActions > 1 ? 's' : ''}`);
    }

    if (totalValue >= highValueThreshold && highValueThreshold > 0) {
      if (!lastHistDate || daysBetween(lastHistDate, DATASET_REFERENCE_DATE) > 30) {
        score += 24;
        reasons.push('Top-20% revenue outlet without visit in 30d');
      }
    }

    if ((hist?.cnt ?? 0) === 0 && (nv?.cnt ?? 0) === 0) {
      score += 22;
      reasons.push('Never visited in historical log');
    }

    if (statusMismatch) {
      score += 14;
      reasons.push(
        o.status_normalized === 'Active'
          ? 'Marked Active but no billing Feb–Jul 2026'
          : `Marked ${o.status_normalized} yet billed in Jul 2026`,
      );
    }

    if (totalValue === 0 && !statusMismatch && reasons.length === 0) {
      reasons.push('No billing recorded (Feb–Jul 2026)');
    } else if (reasons.length === 0 && jul > 0) {
      reasons.push('Billing actively in Jul 2026');
    }

    let tier: PriorityTier = 'Standard';
    if (score >= 40) tier = 'High';
    else if (score >= 18) tier = 'Medium';

    let dupCodes: string[] = [];
    if (o.duplicate_group_codes) {
      try {
        dupCodes = JSON.parse(o.duplicate_group_codes) as string[];
      } catch {
        dupCodes = [];
      }
    }

    return {
      outlet_code: o.outlet_code,
      outlet_name: o.outlet_name,
      outlet_name_raw: o.outlet_name_raw,
      type: o.type,
      town_normalized: o.town_normalized,
      town_raw: o.town_raw,
      territory_bdm_code: o.territory_bdm_code,
      assigned_bdm_code: o.assigned_bdm_code,
      assigned_bdm_name: bdmNames.get(o.assigned_bdm_code) ?? o.assigned_bdm_code,
      historical_top_bdm_code: o.historical_top_bdm_code,
      historical_top_bdm_name: o.historical_top_bdm_code ? (bdmNames.get(o.historical_top_bdm_code) ?? o.historical_top_bdm_code) : null,
      historical_top_bdm_share: o.historical_top_bdm_share,
      historical_bdm_count: o.historical_bdm_count,
      assignment_source: o.assignment_source,
      assignment_needs_review: o.assignment_needs_review === 1,
      owner_name: o.owner_name,
      phone_clean: o.phone_clean,
      phone_raw: o.phone_raw,
      onboarded_date: o.onboarded_date,
      credit_days: o.credit_days,
      credit_days_raw: o.credit_days_raw,
      latitude: o.latitude,
      longitude: o.longitude,
      status_normalized: o.status_normalized,
      status_raw: o.status_raw,
      is_possible_duplicate: o.is_possible_duplicate === 1,
      has_shared_gps: o.has_shared_gps === 1,
      duplicate_group_codes: dupCodes,
      duplicate_notes: o.duplicate_notes,
      total_units_6m: totalUnits,
      total_value_6m: totalValue,
      active_months_6m: activeMonths,
      latest_month: latestMonth,
      latest_month_value: latestValue,
      latest_month_units: latestUnits,
      july_value: jul,
      june_value: jun,
      may_value: may,
      billing_bucket: billingBucket,
      status_mismatch: statusMismatch,
      hist_visit_count: hist?.cnt ?? 0,
      last_hist_visit_date: lastHistDate,
      last_hist_visit_remark: lastRemarkByOutlet.get(o.outlet_code) ?? null,
      new_visit_count: nv?.cnt ?? 0,
      last_new_visit_at: nv?.last_at ?? null,
      last_any_visit_date: lastAnyDate,
      open_action_items: openActions,
      priority_tier: tier,
      priority_score: score,
      priority_reasons: reasons,
    };
  });

  return summaries;
}

export function buildManagementSummary(db: Database.Database): ManagementSummary {
  const outlets = computeAllOutlets(db);
  const bdms = db.prepare('SELECT bdm_code, name, territory FROM bdms ORDER BY bdm_code').all() as {
    bdm_code: string;
    name: string;
    territory: string;
  }[];

  const monthlyRows = db.prepare(`
    SELECT
      month,
      SUM(CASE WHEN value > 0 THEN 1 ELSE 0 END) as active_outlets,
      SUM(units) as units,
      SUM(value) as value
    FROM monthly_billing
    GROUP BY month
    ORDER BY month
  `).all() as { month: string; active_outlets: number; units: number; value: number }[];

  const totalUnits = monthlyRows.reduce((s, r) => s + r.units, 0);
  const totalValue = monthlyRows.reduce((s, r) => s + r.value, 0);
  const activeFeb = monthlyRows.find((r) => r.month === '2026-02')?.active_outlets ?? 0;
  const activeJul = monthlyRows.find((r) => r.month === '2026-07')?.active_outlets ?? 0;

  const histStatsByBdm = db.prepare(`
    SELECT
      bdm_code,
      COUNT(*) as cnt,
      SUM(is_cross_territory) as cross_cnt,
      SUM(CASE WHEN is_suspicious_time = 1 OR has_remark_duration_conflict = 1 THEN 1 ELSE 0 END) as anom_cnt
    FROM historical_visits
    GROUP BY bdm_code
  `).all() as { bdm_code: string; cnt: number; cross_cnt: number; anom_cnt: number }[];
  const histBdmMap = new Map(histStatsByBdm.map((r) => [r.bdm_code, r]));

  const newStatsByBdm = db.prepare(`
    SELECT
      bdm_code,
      SUM(CASE WHEN outcome_status = 'completed' THEN 1 ELSE 0 END) as completed_cnt,
      SUM(CASE WHEN outcome_status = 'completed' AND gps_status = 'captured' THEN 1 ELSE 0 END) as gps_cnt
    FROM visits
    GROUP BY bdm_code
  `).all() as { bdm_code: string; completed_cnt: number; gps_cnt: number }[];
  const newBdmMap = new Map(newStatsByBdm.map((r) => [r.bdm_code, r]));

  const openActionsByBdm = db.prepare(`
    SELECT assigned_bdm_code as bdm_code, COUNT(*) as cnt
    FROM visit_action_items
    WHERE status = 'open'
    GROUP BY assigned_bdm_code
  `).all() as { bdm_code: string; cnt: number }[];
  const actionBdmMap = new Map(openActionsByBdm.map((r) => [r.bdm_code, r.cnt]));

  const totalHistVisits = (db.prepare('SELECT COUNT(*) as cnt FROM historical_visits').get() as { cnt: number }).cnt;
  const newVisitsTotals = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN outcome_status = 'completed' THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN outcome_status = 'completed' AND gps_status = 'captured' THEN 1 ELSE 0 END) as gps_captured
    FROM visits
  `).get() as { total: number; completed: number | null; gps_captured: number | null };
  const openActionTotal = (db.prepare("SELECT COUNT(*) as cnt FROM visit_action_items WHERE status = 'open'").get() as { cnt: number }).cnt;

  const bdmPerformance = bdms.map((b) => {
    const owned = outlets.filter((o) => o.assigned_bdm_code === b.bdm_code);
    const hs = histBdmMap.get(b.bdm_code);
    const ns = newBdmMap.get(b.bdm_code);
    return {
      bdm_code: b.bdm_code,
      name: b.name,
      territory: b.territory,
      assigned_outlets: owned.length,
      active_jul: owned.filter((o) => o.july_value > 0).length,
      stopped_billing: owned.filter((o) => o.billing_bucket === 'Stopped Billing').length,
      high_priority: owned.filter((o) => o.priority_tier === 'High').length,
      total_value_6m: owned.reduce((s, o) => s + o.total_value_6m, 0),
      hist_visits: hs?.cnt ?? 0,
      hist_cross_territory: hs?.cross_cnt ?? 0,
      hist_anomalies: hs?.anom_cnt ?? 0,
      new_visits_completed: ns?.completed_cnt ?? 0,
      new_visits_gps_captured: ns?.gps_cnt ?? 0,
      open_action_items: actionBdmMap.get(b.bdm_code) ?? 0,
    };
  });

  const types: OutletType[] = ['General Trade', 'Mobile Specialist', 'Premium Reseller', 'Multi-Yard'];
  const typeBreakdown = types.map((t) => {
    const list = outlets.filter((o) => o.type === t);
    return {
      type: t,
      outlet_count: list.length,
      active_jul: list.filter((o) => o.july_value > 0).length,
      total_value_6m: list.reduce((s, o) => s + o.total_value_6m, 0),
    };
  });

  const watchlist = [...outlets]
    .filter((o) => o.priority_tier === 'High')
    .sort((a, b) => b.priority_score - a.priority_score || b.total_value_6m - a.total_value_6m)
    .slice(0, 15);

  return {
    totals: {
      total_outlets: outlets.length,
      total_bdms: bdms.length,
      total_units_6m: totalUnits,
      total_value_6m: totalValue,
      avg_monthly_value: monthlyRows.length > 0 ? Math.round(totalValue / monthlyRows.length) : 0,
      active_outlets_feb: activeFeb,
      active_outlets_jul: activeJul,
      stopped_billing_count: outlets.filter((o) => o.billing_bucket === 'Stopped Billing').length,
      declining_3m_count: outlets.filter((o) => o.may_value > o.june_value && o.june_value > o.july_value && o.may_value > 0).length,
      never_billed_count: outlets.filter((o) => o.total_value_6m === 0).length,
      high_priority_count: outlets.filter((o) => o.priority_tier === 'High').length,
      historical_visits_total: totalHistVisits,
      new_visits_total: newVisitsTotals.total,
      new_visits_completed: newVisitsTotals.completed ?? 0,
      new_visits_gps_captured: newVisitsTotals.gps_captured ?? 0,
      open_action_items: openActionTotal,
      possible_duplicates: outlets.filter((o) => o.is_possible_duplicate).length,
      shared_gps_outlets: outlets.filter((o) => o.has_shared_gps).length,
      assignments_needing_review: outlets.filter((o) => o.assignment_needs_review).length,
      never_visited_outlets: outlets.filter((o) => o.hist_visit_count === 0 && o.new_visit_count === 0).length,
    },
    monthly_trend: monthlyRows,
    bdm_performance: bdmPerformance,
    type_breakdown: typeBreakdown,
    priority_watchlist: watchlist,
  };
}
