import express from 'express';
import path from 'path';
import { z } from 'zod';
import { getDb, getDbPath } from './db.ts';
import { buildManagementSummary, computeAllOutlets, haversineMeters } from './analytics.ts';
import type { ActionItem, FieldVisit, OutletType, VisitChecklistResponse } from '../src/shared/types.ts';

const router = express.Router();

const OUTLET_TYPES: OutletType[] = [
  'General Trade',
  'Mobile Specialist',
  'Premium Reseller',
  'Multi-Yard',
];

function hydrateVisit(db: ReturnType<typeof getDb>, row: Record<string, unknown>, includeDetails = false): FieldVisit {
  const visitId = row.id as number;
  const counts = db.prepare(`
    SELECT COUNT(*) as total, SUM(CASE WHEN checked = 1 THEN 1 ELSE 0 END) as checked_cnt
    FROM visit_checklist_responses
    WHERE visit_id = ?
  `).get(visitId) as { total: number; checked_cnt: number | null };

  const base: FieldVisit = {
    id: visitId,
    bdm_code: String(row.bdm_code),
    bdm_name: String(row.bdm_name ?? row.bdm_code),
    outlet_code: String(row.outlet_code),
    outlet_name: String(row.outlet_name ?? row.outlet_code),
    outlet_type: String(row.outlet_type ?? 'General Trade') as OutletType,
    town_normalized: String(row.town_normalized ?? ''),
    purpose: String(row.purpose),
    check_in_at: String(row.check_in_at),
    check_out_at: row.check_out_at ? String(row.check_out_at) : null,
    duration_mins: row.duration_mins !== null && row.duration_mins !== undefined ? Number(row.duration_mins) : null,
    gps_status: String(row.gps_status) as FieldVisit['gps_status'],
    gps_lat: row.gps_lat !== null && row.gps_lat !== undefined ? Number(row.gps_lat) : null,
    gps_lng: row.gps_lng !== null && row.gps_lng !== undefined ? Number(row.gps_lng) : null,
    gps_accuracy_m: row.gps_accuracy_m !== null && row.gps_accuracy_m !== undefined ? Number(row.gps_accuracy_m) : null,
    distance_to_outlet_m: row.distance_to_outlet_m !== null && row.distance_to_outlet_m !== undefined ? Number(row.distance_to_outlet_m) : null,
    gps_note: row.gps_note ? String(row.gps_note) : null,
    sales_discussion: String(row.sales_discussion ?? ''),
    issues_noted: String(row.issues_noted ?? ''),
    payment_discussion: String(row.payment_discussion ?? ''),
    next_order_plan: String(row.next_order_plan ?? ''),
    notes: String(row.notes ?? ''),
    outcome_status: String(row.outcome_status) as FieldVisit['outcome_status'],
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    checklist_total: counts.total ?? 0,
    checklist_checked: counts.checked_cnt ?? 0,
    has_shared_gps: Number(row.has_shared_gps ?? 0) === 1,
  };

  if (includeDetails) {
    const clRows = db.prepare(`
      SELECT id, visit_id, template_item_id, item_order, label_snapshot, checked, remark
      FROM visit_checklist_responses
      WHERE visit_id = ?
      ORDER BY item_order ASC, id ASC
    `).all(visitId) as Record<string, unknown>[];

    base.checklist = clRows.map((c): VisitChecklistResponse => ({
      id: Number(c.id),
      visit_id: Number(c.visit_id),
      template_item_id: c.template_item_id !== null ? Number(c.template_item_id) : null,
      item_order: Number(c.item_order),
      label_snapshot: String(c.label_snapshot),
      checked: Number(c.checked) === 1,
      remark: String(c.remark ?? ''),
    }));

    const aiRows = db.prepare(`
      SELECT a.*, o.outlet_name, o.town_normalized, b.name as assigned_bdm_name
      FROM visit_action_items a
      JOIN outlets o ON o.outlet_code = a.outlet_code
      JOIN bdms b ON b.bdm_code = a.assigned_bdm_code
      WHERE a.visit_id = ?
      ORDER BY a.id ASC
    `).all(visitId) as Record<string, unknown>[];

    base.action_items = aiRows.map(hydrateActionItem);
  }

  return base;
}

function hydrateActionItem(a: Record<string, unknown>): ActionItem {
  return {
    id: Number(a.id),
    visit_id: a.visit_id !== null && a.visit_id !== undefined ? Number(a.visit_id) : null,
    outlet_code: String(a.outlet_code),
    outlet_name: String(a.outlet_name ?? a.outlet_code),
    town_normalized: String(a.town_normalized ?? ''),
    assigned_bdm_code: String(a.assigned_bdm_code),
    assigned_bdm_name: String(a.assigned_bdm_name ?? a.assigned_bdm_code),
    description: String(a.description),
    due_date: a.due_date ? String(a.due_date) : null,
    status: a.status === 'done' ? 'done' : 'open',
    created_at: String(a.created_at),
    completed_at: a.completed_at ? String(a.completed_at) : null,
  };
}

// Health check
router.get('/health', (_req, res) => {
  const db = getDb();
  const outletCount = (db.prepare('SELECT COUNT(*) as cnt FROM outlets').get() as { cnt: number }).cnt;
  res.json({ status: 'ok', database: path.basename(getDbPath()), outlets: outletCount });
});

// BDMs list (with configurable daily visit target)
router.get('/bdms', (_req, res) => {
  const db = getDb();
  const bdms = db.prepare(`
    SELECT
      b.*,
      COALESCE(p.daily_visit_target, 6) as daily_visit_target
    FROM bdms b
    LEFT JOIN bdm_preferences p ON p.bdm_code = b.bdm_code
    ORDER BY b.bdm_code
  `).all();
  res.json({ bdms });
});

const bdmPrefSchema = z.object({
  daily_visit_target: z.number().int().min(1, 'Target must be at least 1 visit').max(25, 'Target cannot exceed 25 visits/day'),
});

router.put('/bdms/:code/preferences', (req, res) => {
  const parsed = bdmPrefSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid preference payload' });
    return;
  }
  const db = getDb();
  const code = req.params.code.trim().toUpperCase();
  const exists = db.prepare('SELECT bdm_code FROM bdms WHERE bdm_code = ?').get(code);
  if (!exists) {
    res.status(404).json({ error: `BDM ${code} not found` });
    return;
  }
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO bdm_preferences (bdm_code, daily_visit_target, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(bdm_code) DO UPDATE SET
      daily_visit_target = excluded.daily_visit_target,
      updated_at = excluded.updated_at
  `).run(code, parsed.data.daily_visit_target, nowIso);

  res.json({ ok: true, bdm_code: code, daily_visit_target: parsed.data.daily_visit_target });
});

// Outlets list with filters & sorting
router.get('/outlets', (req, res) => {
  const db = getDb();
  let list = computeAllOutlets(db);

  const bdm = typeof req.query.bdm === 'string' ? req.query.bdm.trim() : '';
  const territory = typeof req.query.territory === 'string' ? req.query.territory.trim() : '';
  const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
  const priority = typeof req.query.priority === 'string' ? req.query.priority.trim() : '';
  const billingBucket = typeof req.query.billing === 'string' ? req.query.billing.trim() : '';
  const flag = typeof req.query.flag === 'string' ? req.query.flag.trim() : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort.trim() : 'priority';
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(1000, Math.max(1, parseInt(String(req.query.pageSize ?? '25'), 10) || 25));

  if (bdm) {
    list = list.filter((o) => o.assigned_bdm_code === bdm);
  }
  if (territory) {
    list = list.filter((o) => o.town_normalized === territory);
  }
  if (type) {
    list = list.filter((o) => o.type === type);
  }
  if (priority) {
    list = list.filter((o) => o.priority_tier === priority);
  }
  if (billingBucket === 'Billed in Jul') {
    list = list.filter((o) => o.july_value > 0);
  } else if (billingBucket) {
    list = list.filter((o) => o.billing_bucket === billingBucket);
  }
  if (flag === 'duplicate') {
    list = list.filter((o) => o.is_possible_duplicate);
  } else if (flag === 'shared_gps') {
    list = list.filter((o) => o.has_shared_gps);
  } else if (flag === 'missing_gps') {
    list = list.filter((o) => o.latitude === null || o.longitude === null);
  } else if (flag === 'review_assignment') {
    list = list.filter((o) => o.assignment_needs_review);
  } else if (flag === 'status_mismatch') {
    list = list.filter((o) => o.status_mismatch);
  } else if (flag === 'never_visited') {
    list = list.filter((o) => o.hist_visit_count === 0 && o.new_visit_count === 0);
  }

  if (q) {
    list = list.filter(
      (o) =>
        o.outlet_code.toLowerCase().includes(q) ||
        o.outlet_name.toLowerCase().includes(q) ||
        o.owner_name.toLowerCase().includes(q) ||
        o.town_normalized.toLowerCase().includes(q),
    );
  }

  if (sort === 'priority') {
    list.sort((a, b) => b.priority_score - a.priority_score || b.total_value_6m - a.total_value_6m || a.outlet_code.localeCompare(b.outlet_code));
  } else if (sort === 'revenue_desc') {
    list.sort((a, b) => b.total_value_6m - a.total_value_6m);
  } else if (sort === 'name_asc') {
    list.sort((a, b) => a.outlet_name.localeCompare(b.outlet_name));
  } else if (sort === 'last_visit_asc') {
    list.sort((a, b) => (a.last_any_visit_date ?? '').localeCompare(b.last_any_visit_date ?? ''));
  }

  const total = list.length;
  const start = (page - 1) * pageSize;
  const items = list.slice(start, start + pageSize);

  res.json({
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    items,
  });
});

// Single outlet detail
router.get('/outlets/:code', (req, res) => {
  const db = getDb();
  const code = req.params.code.trim().toUpperCase();
  const all = computeAllOutlets(db);
  const outlet = all.find((o) => o.outlet_code === code);
  if (!outlet) {
    res.status(404).json({ error: `Outlet ${code} not found` });
    return;
  }

  const billing = db.prepare(`
    SELECT month, units, value
    FROM monthly_billing
    WHERE outlet_code = ?
    ORDER BY month ASC
  `).all(code);

  const histRows = db.prepare(`
    SELECT * FROM historical_visits
    WHERE outlet_code = ?
    ORDER BY visit_date DESC, check_in_time DESC, visit_id DESC
    LIMIT 100
  `).all(code) as Record<string, unknown>[];

  const historical_visits = histRows.map((h) => ({
    visit_id: String(h.visit_id),
    bdm_code: String(h.bdm_code),
    bdm_name: String(h.bdm_name),
    outlet_code: String(h.outlet_code),
    outlet_name: String(h.outlet_name),
    visit_date: String(h.visit_date),
    visit_date_raw: String(h.visit_date_raw),
    check_in_time: h.check_in_time ? String(h.check_in_time) : null,
    duration_mins: h.duration_mins !== null ? Number(h.duration_mins) : null,
    purpose_normalized: String(h.purpose_normalized),
    purpose_raw: h.purpose_raw ? String(h.purpose_raw) : null,
    remarks: h.remarks ? String(h.remarks) : null,
    is_cross_territory: Number(h.is_cross_territory) === 1,
    is_suspicious_time: Number(h.is_suspicious_time) === 1,
    has_remark_duration_conflict: Number(h.has_remark_duration_conflict) === 1,
    is_duplicate_same_day: Number(h.is_duplicate_same_day) === 1,
    has_timestamp_collision: Number(h.has_timestamp_collision) === 1,
  }));

  const newVisitRows = db.prepare(`
    SELECT v.*, b.name as bdm_name, o.outlet_name, o.type as outlet_type, o.town_normalized, o.has_shared_gps
    FROM visits v
    JOIN bdms b ON b.bdm_code = v.bdm_code
    JOIN outlets o ON o.outlet_code = v.outlet_code
    WHERE v.outlet_code = ?
    ORDER BY v.check_in_at DESC
  `).all(code) as Record<string, unknown>[];
  const new_visits = newVisitRows.map((r) => hydrateVisit(db, r, true));

  const actionRows = db.prepare(`
    SELECT a.*, o.outlet_name, o.town_normalized, b.name as assigned_bdm_name
    FROM visit_action_items a
    JOIN outlets o ON o.outlet_code = a.outlet_code
    JOIN bdms b ON b.bdm_code = a.assigned_bdm_code
    WHERE a.outlet_code = ?
    ORDER BY CASE WHEN a.status = 'open' THEN 0 ELSE 1 END, a.created_at DESC
  `).all(code) as Record<string, unknown>[];
  const action_items = actionRows.map(hydrateActionItem);

  const bdmBreakdownRows = db.prepare(`
    SELECT hv.bdm_code, b.name as bdm_name, b.territory, COUNT(*) as visit_count
    FROM historical_visits hv
    JOIN bdms b ON b.bdm_code = hv.bdm_code
    WHERE hv.outlet_code = ?
    GROUP BY hv.bdm_code
    ORDER BY visit_count DESC
  `).all(code) as { bdm_code: string; bdm_name: string; territory: string; visit_count: number }[];
  const totalHistForOutlet = bdmBreakdownRows.reduce((s, r) => s + r.visit_count, 0);
  const bdm_visit_breakdown = bdmBreakdownRows.map((r) => ({
    ...r,
    share_pct: totalHistForOutlet > 0 ? Math.round((r.visit_count / totalHistForOutlet) * 1000) / 10 : 0,
  }));

  const related_outlets = outlet.duplicate_group_codes.map((rc) => {
    const ro = all.find((x) => x.outlet_code === rc);
    if (!ro) return null;
    const sameGps =
      outlet.latitude !== null &&
      outlet.longitude !== null &&
      ro.latitude === outlet.latitude &&
      ro.longitude === outlet.longitude;
    const sameOwner = outlet.owner_name.toLowerCase() === ro.owner_name.toLowerCase();
    const rel = sameGps && sameOwner
      ? 'Shared GPS & same owner'
      : sameGps
      ? 'Shared GPS coordinates'
      : 'Same owner in town';
    return {
      outlet_code: ro.outlet_code,
      outlet_name: ro.outlet_name,
      town_normalized: ro.town_normalized,
      owner_name: ro.owner_name,
      relation: rel,
      total_value_6m: ro.total_value_6m,
    };
  }).filter(Boolean);

  res.json({
    outlet,
    billing,
    historical_visits,
    new_visits,
    action_items,
    bdm_visit_breakdown,
    related_outlets,
  });
});

// Management override / confirmation of inferred BDM assignment
const assignSchema = z.object({
  assigned_bdm_code: z.string().min(1),
  mark_reviewed: z.boolean().optional().default(true),
});

router.patch('/outlets/:code/assignment', (req, res) => {
  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid BDM assignment payload', details: parsed.error.flatten() });
    return;
  }
  const db = getDb();
  const code = req.params.code.trim().toUpperCase();
  const bdmExists = db.prepare('SELECT bdm_code FROM bdms WHERE bdm_code = ?').get(parsed.data.assigned_bdm_code);
  if (!bdmExists) {
    res.status(400).json({ error: 'Selected BDM does not exist' });
    return;
  }
  const outletExists = db.prepare('SELECT outlet_code FROM outlets WHERE outlet_code = ?').get(code);
  if (!outletExists) {
    res.status(404).json({ error: 'Outlet not found' });
    return;
  }

  db.prepare(`
    UPDATE outlets
    SET assigned_bdm_code = ?, assignment_source = 'manual_override', assignment_needs_review = ?
    WHERE outlet_code = ?
  `).run(parsed.data.assigned_bdm_code, parsed.data.mark_reviewed ? 0 : 1, code);

  res.json({ ok: true, outlet_code: code, assigned_bdm_code: parsed.data.assigned_bdm_code });
});

// Checklist templates (max 5 items per real outlet type!)
router.get('/checklists', (req, res) => {
  const db = getDb();
  const filterType = typeof req.query.outlet_type === 'string' ? req.query.outlet_type.trim() : '';
  let rows: Record<string, unknown>[];
  if (filterType) {
    rows = db.prepare(`
      SELECT * FROM checklist_templates
      WHERE outlet_type = ? AND is_active = 1
      ORDER BY item_order ASC, id ASC
    `).all(filterType) as Record<string, unknown>[];
  } else {
    rows = db.prepare(`
      SELECT * FROM checklist_templates
      WHERE is_active = 1
      ORDER BY outlet_type ASC, item_order ASC, id ASC
    `).all() as Record<string, unknown>[];
  }
  const items = rows.map((r) => ({
    id: Number(r.id),
    outlet_type: String(r.outlet_type) as OutletType,
    item_order: Number(r.item_order),
    label: String(r.label),
    helper_text: r.helper_text ? String(r.helper_text) : null,
    is_active: Number(r.is_active) === 1,
  }));
  res.json({ outlet_types: OUTLET_TYPES, items });
});

const checklistUpdateSchema = z.object({
  items: z.array(z.object({
    label: z.string().trim().min(3, 'Each item needs at least 3 characters').max(140),
    helper_text: z.string().trim().max(180).optional().nullable(),
  })).min(1, 'At least 1 checklist item is required').max(5, 'Maximum 5 checklist items allowed per outlet type'),
});

router.put('/checklists/:outletType', (req, res) => {
  const outletType = decodeURIComponent(req.params.outletType) as OutletType;
  if (!OUTLET_TYPES.includes(outletType)) {
    res.status(400).json({ error: `Unknown outlet type. Must be one of: ${OUTLET_TYPES.join(', ')}` });
    return;
  }
  const parsed = checklistUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid checklist items', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare('UPDATE checklist_templates SET is_active = 0 WHERE outlet_type = ?').run(outletType);
    const insert = db.prepare(`
      INSERT INTO checklist_templates (outlet_type, item_order, label, helper_text, is_active)
      VALUES (?, ?, ?, ?, 1)
    `);
    parsed.data.items.forEach((item, idx) => {
      insert.run(outletType, idx + 1, item.label.trim(), item.helper_text?.trim() || null);
    });
  });
  tx();

  const updated = db.prepare(`
    SELECT * FROM checklist_templates
    WHERE outlet_type = ? AND is_active = 1
    ORDER BY item_order ASC
  `).all(outletType) as Record<string, unknown>[];

  res.json({
    ok: true,
    outlet_type: outletType,
    items: updated.map((r) => ({
      id: Number(r.id),
      outlet_type: String(r.outlet_type) as OutletType,
      item_order: Number(r.item_order),
      label: String(r.label),
      helper_text: r.helper_text ? String(r.helper_text) : null,
      is_active: true,
    })),
  });
});

// Start a new visit (Check-In)
const checkinSchema = z.object({
  bdm_code: z.string().min(1),
  outlet_code: z.string().min(1),
  purpose: z.string().min(1).max(80),
  gps_status: z.enum(['captured', 'unavailable', 'denied']),
  gps_lat: z.number().finite().min(-90).max(90).optional().nullable(),
  gps_lng: z.number().finite().min(-180).max(180).optional().nullable(),
  gps_accuracy_m: z.number().finite().min(0).optional().nullable(),
  gps_note: z.string().max(240).optional().nullable(),
});

router.post('/visits/checkin', (req, res) => {
  const parsed = checkinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid check-in payload', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const data = parsed.data;
  const bdm = db.prepare('SELECT bdm_code FROM bdms WHERE bdm_code = ?').get(data.bdm_code);
  if (!bdm) {
    res.status(400).json({ error: 'Invalid BDM code' });
    return;
  }
  const outlet = db.prepare('SELECT outlet_code, type, latitude, longitude, has_shared_gps FROM outlets WHERE outlet_code = ?').get(data.outlet_code) as {
    outlet_code: string;
    type: OutletType;
    latitude: number | null;
    longitude: number | null;
    has_shared_gps: number;
  } | undefined;
  if (!outlet) {
    res.status(404).json({ error: 'Outlet not found' });
    return;
  }

  let distance: number | null = null;
  if (
    data.gps_status === 'captured' &&
    data.gps_lat != null &&
    data.gps_lng != null &&
    outlet.latitude !== null &&
    outlet.longitude !== null
  ) {
    distance = haversineMeters(data.gps_lat, data.gps_lng, outlet.latitude, outlet.longitude);
  }

  let defaultNote = data.gps_note ?? null;
  if (!defaultNote) {
    if (data.gps_status === 'captured') {
      defaultNote = outlet.has_shared_gps
        ? 'GPS captured as supporting evidence. Note: this outlet shares coordinates with another outlet.'
        : 'GPS captured as supporting evidence only (not absolute proof of outlet visit).';
    } else if (data.gps_status === 'denied') {
      defaultNote = 'Location permission denied by browser/device.';
    } else {
      defaultNote = 'GPS unavailable at check-in.';
    }
  }

  const nowIso = new Date().toISOString();
  const templateItems = db.prepare(`
    SELECT id, item_order, label
    FROM checklist_templates
    WHERE outlet_type = ? AND is_active = 1
    ORDER BY item_order ASC
    LIMIT 5
  `).all(outlet.type) as { id: number; item_order: number; label: string }[];

  let newVisitId = 0;
  const tx = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO visits (
        bdm_code, outlet_code, purpose, check_in_at, gps_status,
        gps_lat, gps_lng, gps_accuracy_m, distance_to_outlet_m, gps_note,
        outcome_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?, ?)
    `).run(
      data.bdm_code,
      data.outlet_code,
      data.purpose.trim(),
      nowIso,
      data.gps_status,
      data.gps_status === 'captured' ? (data.gps_lat ?? null) : null,
      data.gps_status === 'captured' ? (data.gps_lng ?? null) : null,
      data.gps_status === 'captured' ? (data.gps_accuracy_m ?? null) : null,
      distance,
      defaultNote,
      nowIso,
      nowIso,
    );
    newVisitId = Number(info.lastInsertRowid);

    const insertCl = db.prepare(`
      INSERT INTO visit_checklist_responses (visit_id, template_item_id, item_order, label_snapshot, checked, remark)
      VALUES (?, ?, ?, ?, 0, '')
    `);
    templateItems.forEach((item, idx) => {
      insertCl.run(newVisitId, item.id, idx + 1, item.label);
    });
  });
  tx();

  const row = db.prepare(`
    SELECT v.*, b.name as bdm_name, o.outlet_name, o.type as outlet_type, o.town_normalized, o.has_shared_gps
    FROM visits v
    JOIN bdms b ON b.bdm_code = v.bdm_code
    JOIN outlets o ON o.outlet_code = v.outlet_code
    WHERE v.id = ?
  `).get(newVisitId) as Record<string, unknown>;

  res.status(201).json({ visit: hydrateVisit(db, row, true) });
});

// List new app-recorded visits
router.get('/visits', (req, res) => {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (typeof req.query.bdm === 'string' && req.query.bdm.trim()) {
    conditions.push('v.bdm_code = ?');
    params.push(req.query.bdm.trim());
  }
  if (typeof req.query.outlet === 'string' && req.query.outlet.trim()) {
    conditions.push('v.outlet_code = ?');
    params.push(req.query.outlet.trim());
  }
  if (typeof req.query.status === 'string' && req.query.status.trim()) {
    conditions.push('v.outcome_status = ?');
    params.push(req.query.status.trim());
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT v.*, b.name as bdm_name, o.outlet_name, o.type as outlet_type, o.town_normalized, o.has_shared_gps
    FROM visits v
    JOIN bdms b ON b.bdm_code = v.bdm_code
    JOIN outlets o ON o.outlet_code = v.outlet_code
    ${where}
    ORDER BY v.check_in_at DESC
    LIMIT 200
  `).all(...params) as Record<string, unknown>[];

  const includeDetails = req.query.details === 'true';
  res.json({ visits: rows.map((r) => hydrateVisit(db, r, includeDetails)) });
});

// Single visit detail
router.get('/visits/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'Invalid visit ID' });
    return;
  }
  const db = getDb();
  const row = db.prepare(`
    SELECT v.*, b.name as bdm_name, o.outlet_name, o.type as outlet_type, o.town_normalized, o.has_shared_gps
    FROM visits v
    JOIN bdms b ON b.bdm_code = v.bdm_code
    JOIN outlets o ON o.outlet_code = v.outlet_code
    WHERE v.id = ?
  `).get(id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Visit not found' });
    return;
  }
  res.json({ visit: hydrateVisit(db, row, true) });
});

// Update visit draft (checklist, notes, GPS retry)
const updateVisitSchema = z.object({
  purpose: z.string().min(1).max(80).optional(),
  sales_discussion: z.string().max(2000).optional(),
  issues_noted: z.string().max(2000).optional(),
  payment_discussion: z.string().max(2000).optional(),
  next_order_plan: z.string().max(2000).optional(),
  notes: z.string().max(3000).optional(),
  gps_status: z.enum(['captured', 'unavailable', 'denied']).optional(),
  gps_lat: z.number().finite().min(-90).max(90).optional().nullable(),
  gps_lng: z.number().finite().min(-180).max(180).optional().nullable(),
  gps_accuracy_m: z.number().finite().min(0).optional().nullable(),
  gps_note: z.string().max(240).optional().nullable(),
  checklist: z.array(z.object({
    id: z.number().int(),
    checked: z.boolean(),
    remark: z.string().max(500).optional().default(''),
  })).optional(),
});

router.patch('/visits/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'Invalid visit ID' });
    return;
  }
  const parsed = updateVisitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
    return;
  }
  const db = getDb();
  const existing = db.prepare(`
    SELECT v.*, o.latitude as o_lat, o.longitude as o_lng
    FROM visits v
    JOIN outlets o ON o.outlet_code = v.outlet_code
    WHERE v.id = ?
  `).get(id) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Visit not found' });
    return;
  }

  const d = parsed.data;
  const nowIso = new Date().toISOString();

  let gpsDistance = existing.distance_to_outlet_m !== null ? Number(existing.distance_to_outlet_m) : null;
  if (d.gps_status === 'captured' && d.gps_lat != null && d.gps_lng != null && existing.o_lat !== null && existing.o_lng !== null) {
    gpsDistance = haversineMeters(d.gps_lat, d.gps_lng, Number(existing.o_lat), Number(existing.o_lng));
  } else if (d.gps_status && d.gps_status !== 'captured') {
    gpsDistance = null;
  }

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE visits
      SET
        purpose = COALESCE(?, purpose),
        sales_discussion = COALESCE(?, sales_discussion),
        issues_noted = COALESCE(?, issues_noted),
        payment_discussion = COALESCE(?, payment_discussion),
        next_order_plan = COALESCE(?, next_order_plan),
        notes = COALESCE(?, notes),
        gps_status = COALESCE(?, gps_status),
        gps_lat = CASE WHEN ? IS NOT NULL THEN ? ELSE gps_lat END,
        gps_lng = CASE WHEN ? IS NOT NULL THEN ? ELSE gps_lng END,
        gps_accuracy_m = CASE WHEN ? IS NOT NULL THEN ? ELSE gps_accuracy_m END,
        distance_to_outlet_m = ?,
        gps_note = COALESCE(?, gps_note),
        updated_at = ?
      WHERE id = ?
    `).run(
      d.purpose ?? null,
      d.sales_discussion ?? null,
      d.issues_noted ?? null,
      d.payment_discussion ?? null,
      d.next_order_plan ?? null,
      d.notes ?? null,
      d.gps_status ?? null,
      d.gps_status ?? null,
      d.gps_status === 'captured' ? (d.gps_lat ?? null) : null,
      d.gps_status ?? null,
      d.gps_status === 'captured' ? (d.gps_lng ?? null) : null,
      d.gps_status ?? null,
      d.gps_status === 'captured' ? (d.gps_accuracy_m ?? null) : null,
      gpsDistance,
      d.gps_note ?? null,
      nowIso,
      id,
    );

    if (d.checklist) {
      const updateCl = db.prepare(`
        UPDATE visit_checklist_responses
        SET checked = ?, remark = ?
        WHERE id = ? AND visit_id = ?
      `);
      for (const item of d.checklist) {
        updateCl.run(item.checked ? 1 : 0, item.remark ?? '', item.id, id);
      }
    }
  });
  tx();

  const updated = db.prepare(`
    SELECT v.*, b.name as bdm_name, o.outlet_name, o.type as outlet_type, o.town_normalized, o.has_shared_gps
    FROM visits v
    JOIN bdms b ON b.bdm_code = v.bdm_code
    JOIN outlets o ON o.outlet_code = v.outlet_code
    WHERE v.id = ?
  `).get(id) as Record<string, unknown>;

  res.json({ visit: hydrateVisit(db, updated, true) });
});

// Check-out & finalize visit
const checkoutSchema = z.object({
  purpose: z.string().min(1).max(80).optional(),
  sales_discussion: z.string().max(2000).optional().default(''),
  issues_noted: z.string().max(2000).optional().default(''),
  payment_discussion: z.string().max(2000).optional().default(''),
  next_order_plan: z.string().max(2000).optional().default(''),
  notes: z.string().max(3000).optional().default(''),
  checklist: z.array(z.object({
    id: z.number().int(),
    checked: z.boolean(),
    remark: z.string().max(500).optional().default(''),
  })).optional(),
  action_items: z.array(z.object({
    description: z.string().trim().min(3).max(300),
    due_date: z.string().trim().optional().nullable(),
  })).optional().default([]),
});

router.post('/visits/:id/checkout', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'Invalid visit ID' });
    return;
  }
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid check-out data', details: parsed.error.flatten() });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Visit not found' });
    return;
  }

  const d = parsed.data;
  const now = new Date();
  const checkOutIso = now.toISOString();
  const checkInMs = new Date(String(existing.check_in_at)).getTime();
  const diffMs = Math.max(0, now.getTime() - (Number.isNaN(checkInMs) ? now.getTime() : checkInMs));
  const durationMins = Math.max(1, Math.round(diffMs / 60000));

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE visits
      SET
        purpose = COALESCE(?, purpose),
        check_out_at = ?,
        duration_mins = ?,
        sales_discussion = ?,
        issues_noted = ?,
        payment_discussion = ?,
        next_order_plan = ?,
        notes = ?,
        outcome_status = 'completed',
        updated_at = ?
      WHERE id = ?
    `).run(
      d.purpose ?? null,
      checkOutIso,
      durationMins,
      d.sales_discussion ?? '',
      d.issues_noted ?? '',
      d.payment_discussion ?? '',
      d.next_order_plan ?? '',
      d.notes ?? '',
      checkOutIso,
      id,
    );

    if (d.checklist) {
      const updateCl = db.prepare(`
        UPDATE visit_checklist_responses
        SET checked = ?, remark = ?
        WHERE id = ? AND visit_id = ?
      `);
      for (const item of d.checklist) {
        updateCl.run(item.checked ? 1 : 0, item.remark ?? '', item.id, id);
      }
    }

    if (d.action_items && d.action_items.length > 0) {
      const insertAction = db.prepare(`
        INSERT INTO visit_action_items (
          visit_id, outlet_code, assigned_bdm_code, description, due_date, status, created_at
        ) VALUES (?, ?, ?, ?, ?, 'open', ?)
      `);
      for (const ai of d.action_items) {
        insertAction.run(
          id,
          String(existing.outlet_code),
          String(existing.bdm_code),
          ai.description.trim(),
          ai.due_date?.trim() || null,
          checkOutIso,
        );
      }
    }
  });
  tx();

  const updated = db.prepare(`
    SELECT v.*, b.name as bdm_name, o.outlet_name, o.type as outlet_type, o.town_normalized, o.has_shared_gps
    FROM visits v
    JOIN bdms b ON b.bdm_code = v.bdm_code
    JOIN outlets o ON o.outlet_code = v.outlet_code
    WHERE v.id = ?
  `).get(id) as Record<string, unknown>;

  res.json({ visit: hydrateVisit(db, updated, true) });
});

router.delete('/visits/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'Invalid visit ID' });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT outcome_status FROM visits WHERE id = ?').get(id) as { outcome_status: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Visit not found' });
    return;
  }
  if (existing.outcome_status !== 'in_progress') {
    res.status(400).json({ error: 'Only in-progress draft visits can be cancelled/deleted.' });
    return;
  }
  db.prepare('DELETE FROM visits WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Historical CSV visits with trust anomaly filters
router.get('/historical-visits', (req, res) => {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (typeof req.query.bdm === 'string' && req.query.bdm.trim()) {
    conditions.push('bdm_code = ?');
    params.push(req.query.bdm.trim());
  }
  if (typeof req.query.purpose === 'string' && req.query.purpose.trim()) {
    conditions.push('purpose_normalized = ?');
    params.push(req.query.purpose.trim());
  }
  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    const q = `%${req.query.q.trim().toLowerCase()}%`;
    conditions.push('(LOWER(outlet_code) LIKE ? OR LOWER(outlet_name) LIKE ? OR LOWER(visit_id) LIKE ? OR LOWER(COALESCE(remarks, \'\')) LIKE ?)');
    params.push(q, q, q, q);
  }
  const anomaly = typeof req.query.anomaly === 'string' ? req.query.anomaly.trim() : '';
  if (anomaly === 'suspicious_time') conditions.push('is_suspicious_time = 1');
  else if (anomaly === 'remark_conflict') conditions.push('has_remark_duration_conflict = 1');
  else if (anomaly === 'cross_territory') conditions.push('is_cross_territory = 1');
  else if (anomaly === 'duplicate_same_day') conditions.push('is_duplicate_same_day = 1');
  else if (anomaly === 'timestamp_collision') conditions.push('has_timestamp_collision = 1');
  else if (anomaly === 'any') {
    conditions.push('(is_suspicious_time = 1 OR has_remark_duration_conflict = 1 OR is_cross_territory = 1 OR has_timestamp_collision = 1)');
  }

  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize ?? '25'), 10) || 25));
  const offset = (page - 1) * pageSize;

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = (db.prepare(`SELECT COUNT(*) as cnt FROM historical_visits ${where}`).get(...params) as { cnt: number }).cnt;
  const rows = db.prepare(`
    SELECT * FROM historical_visits
    ${where}
    ORDER BY visit_date DESC, check_in_time DESC, visit_id DESC
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset) as Record<string, unknown>[];

  res.json({
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    items: rows.map((h) => ({
      visit_id: String(h.visit_id),
      bdm_code: String(h.bdm_code),
      bdm_name: String(h.bdm_name),
      outlet_code: String(h.outlet_code),
      outlet_name: String(h.outlet_name),
      visit_date: String(h.visit_date),
      visit_date_raw: String(h.visit_date_raw),
      check_in_time: h.check_in_time ? String(h.check_in_time) : null,
      duration_mins: h.duration_mins !== null ? Number(h.duration_mins) : null,
      purpose_normalized: String(h.purpose_normalized),
      purpose_raw: h.purpose_raw ? String(h.purpose_raw) : null,
      remarks: h.remarks ? String(h.remarks) : null,
      is_cross_territory: Number(h.is_cross_territory) === 1,
      is_suspicious_time: Number(h.is_suspicious_time) === 1,
      has_remark_duration_conflict: Number(h.has_remark_duration_conflict) === 1,
      is_duplicate_same_day: Number(h.is_duplicate_same_day) === 1,
      has_timestamp_collision: Number(h.has_timestamp_collision) === 1,
    })),
  });
});

// Action items
router.get('/action-items', (req, res) => {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (typeof req.query.bdm === 'string' && req.query.bdm.trim()) {
    conditions.push('a.assigned_bdm_code = ?');
    params.push(req.query.bdm.trim());
  }
  if (typeof req.query.outlet === 'string' && req.query.outlet.trim()) {
    conditions.push('a.outlet_code = ?');
    params.push(req.query.outlet.trim());
  }
  if (typeof req.query.status === 'string' && req.query.status.trim()) {
    conditions.push('a.status = ?');
    params.push(req.query.status.trim());
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT a.*, o.outlet_name, o.town_normalized, b.name as assigned_bdm_name
    FROM visit_action_items a
    JOIN outlets o ON o.outlet_code = a.outlet_code
    JOIN bdms b ON b.bdm_code = a.assigned_bdm_code
    ${where}
    ORDER BY CASE WHEN a.status = 'open' THEN 0 ELSE 1 END, COALESCE(a.due_date, '9999-12-31') ASC, a.created_at DESC
  `).all(...params) as Record<string, unknown>[];

  res.json({ items: rows.map(hydrateActionItem) });
});

const createActionSchema = z.object({
  outlet_code: z.string().min(1),
  assigned_bdm_code: z.string().min(1),
  description: z.string().trim().min(3).max(300),
  due_date: z.string().trim().optional().nullable(),
});

router.post('/action-items', (req, res) => {
  const parsed = createActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid action item', details: parsed.error.flatten() });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const nowIso = new Date().toISOString();
  const info = db.prepare(`
    INSERT INTO visit_action_items (outlet_code, assigned_bdm_code, description, due_date, status, created_at)
    VALUES (?, ?, ?, ?, 'open', ?)
  `).run(d.outlet_code, d.assigned_bdm_code, d.description, d.due_date?.trim() || null, nowIso);

  const row = db.prepare(`
    SELECT a.*, o.outlet_name, o.town_normalized, b.name as assigned_bdm_name
    FROM visit_action_items a
    JOIN outlets o ON o.outlet_code = a.outlet_code
    JOIN bdms b ON b.bdm_code = a.assigned_bdm_code
    WHERE a.id = ?
  `).get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  res.status(201).json({ item: hydrateActionItem(row) });
});

const patchActionSchema = z.object({
  status: z.enum(['open', 'done']).optional(),
  description: z.string().trim().min(3).max(300).optional(),
  due_date: z.string().trim().optional().nullable(),
});

router.patch('/action-items/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'Invalid action item ID' });
    return;
  }
  const parsed = patchActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update', details: parsed.error.flatten() });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM visit_action_items WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Action item not found' });
    return;
  }
  const d = parsed.data;
  const completedAt = d.status === 'done' ? new Date().toISOString() : d.status === 'open' ? null : undefined;

  if (d.status !== undefined) {
    db.prepare(`
      UPDATE visit_action_items
      SET
        status = ?,
        completed_at = ?,
        description = COALESCE(?, description),
        due_date = CASE WHEN ? IS NOT NULL THEN ? ELSE due_date END
      WHERE id = ?
    `).run(d.status, completedAt ?? null, d.description ?? null, d.due_date !== undefined ? 1 : null, d.due_date ?? null, id);
  } else {
    db.prepare(`
      UPDATE visit_action_items
      SET
        description = COALESCE(?, description),
        due_date = CASE WHEN ? IS NOT NULL THEN ? ELSE due_date END
      WHERE id = ?
    `).run(d.description ?? null, d.due_date !== undefined ? 1 : null, d.due_date ?? null, id);
  }

  const row = db.prepare(`
    SELECT a.*, o.outlet_name, o.town_normalized, b.name as assigned_bdm_name
    FROM visit_action_items a
    JOIN outlets o ON o.outlet_code = a.outlet_code
    JOIN bdms b ON b.bdm_code = a.assigned_bdm_code
    WHERE a.id = ?
  `).get(id) as Record<string, unknown>;

  res.json({ item: hydrateActionItem(row) });
});

// Management summary & billing analytics
router.get('/management/summary', (req, res) => {
  const db = getDb();
  const bdm = typeof req.query.bdm === 'string' ? req.query.bdm.trim() : undefined;
  const type = typeof req.query.type === 'string' ? req.query.type.trim() : undefined;
  res.json(buildManagementSummary(db, { bdm, type }));
});

// Data Quality & Review Queue
router.get('/data-quality', (_req, res) => {
  const db = getDb();
  const outlets = computeAllOutlets(db);

  const anomalyCounts = db.prepare(`
    SELECT
      SUM(is_suspicious_time) as suspicious_time,
      SUM(has_remark_duration_conflict) as remark_conflict,
      SUM(is_cross_territory) as cross_territory,
      SUM(is_duplicate_same_day) as duplicate_same_day,
      SUM(has_timestamp_collision) as timestamp_collision
    FROM historical_visits
  `).get() as {
    suspicious_time: number;
    remark_conflict: number;
    cross_territory: number;
    duplicate_same_day: number;
    timestamp_collision: number;
  };

  const duplicates = outlets.filter((o) => o.is_possible_duplicate);
  const assignmentsForReview = outlets.filter((o) => o.assignment_needs_review);
  const statusMismatches = outlets.filter((o) => o.status_mismatch);

  res.json({
    counts: {
      total_outlets: outlets.length,
      possible_duplicates: duplicates.length,
      shared_gps_outlets: outlets.filter((o) => o.has_shared_gps).length,
      missing_gps_outlets: outlets.filter((o) => o.latitude === null || o.longitude === null).length,
      assignments_needing_review: assignmentsForReview.length,
      inferred_conflicts: outlets.filter((o) => o.assignment_source === 'inferred_conflict').length,
      inferred_multi_bdm: outlets.filter((o) => o.assignment_source === 'inferred_multi_bdm').length,
      never_visited_outlets: outlets.filter((o) => o.hist_visit_count === 0 && o.new_visit_count === 0).length,
      status_mismatches: statusMismatches.length,
      hist_suspicious_time: anomalyCounts.suspicious_time ?? 0,
      hist_remark_conflict: anomalyCounts.remark_conflict ?? 0,
      hist_cross_territory: anomalyCounts.cross_territory ?? 0,
      hist_duplicate_same_day: anomalyCounts.duplicate_same_day ?? 0,
      hist_timestamp_collision: anomalyCounts.timestamp_collision ?? 0,
    },
    duplicates,
    assignments_for_review: assignmentsForReview,
    status_mismatches: statusMismatches.slice(0, 120),
  });
});

export default router;
