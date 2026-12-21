import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import type Database from 'better-sqlite3';
import type { OutletType } from '../src/shared/types.ts';

const TOWN_MAP: Record<string, string> = {
  madras: 'Chennai',
  chennai: 'Chennai',
  mdu: 'Madurai',
  madurai: 'Madurai',
  cbe: 'Coimbatore',
  coimbatore: 'Coimbatore',
  tanjore: 'Thanjavur',
  thanjavur: 'Thanjavur',
  tiruchirappalli: 'Trichy',
  trichy: 'Trichy',
  nellai: 'Tirunelveli',
  tirunelveli: 'Tirunelveli',
  tiruppur: 'Tirupur',
  tirupur: 'Tirupur',
  karur: 'Karur',
  vellore: 'Vellore',
  erode: 'Erode',
  dindigul: 'Dindigul',
  salem: 'Salem',
};

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function normalizeTown(raw: string): string {
  const key = raw.trim().toLowerCase();
  return TOWN_MAP[key] ?? raw.trim();
}

function normalizePhone(raw: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned || cleaned === '0') return null;
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 10) return digits;
  return digits || null;
}

function normalizeDate(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD/MM/YYYY
  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const [, d, m, y] = slashMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  // DD-MMM-YY or DD-MMM-YYYY
  const mmmMatch = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/);
  if (mmmMatch) {
    const [, d, mStr, yStr] = mmmMatch;
    const m = MONTH_MAP[mStr.toLowerCase()];
    const y = yStr.length === 2 ? `20${yStr}` : yStr;
    if (m) return `${y}-${m}-${d.padStart(2, '0')}`;
  }
  return s;
}

function normalizeCreditDays(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (s.toUpperCase() === 'COD') return 0;
  const numMatch = s.match(/\d+/);
  return numMatch ? parseInt(numMatch[0], 10) : null;
}

function normalizeStatus(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (!s) return 'Unknown';
  if (s === 'active') return 'Active';
  if (s === 'dormant') return 'Dormant';
  if (s === 'hold') return 'Hold';
  if (s === 'inactive') return 'Inactive';
  return raw.trim();
}

function normalizePurpose(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (!s) return 'Unspecified';
  if (s === 'routine' || s === 'routine visit') return 'Routine visit';
  if (s === 'followup' || s === 'follow up') return 'Follow up';
  if (s === 'new onboarding') return 'New onboarding';
  if (s === 'collection') return 'Collection';
  if (s === 'order') return 'Order';
  if (s === 'complaint') return 'Complaint';
  if (s === 'stock check') return 'Stock check';
  return raw.trim();
}

function resolveCsvPath(candidates: string[]): string {
  const dirs = [
    path.resolve(process.cwd(), 'public', 'assets', 'aistudio'),
    path.resolve(process.cwd(), 'data', 'csv'),
    path.resolve(process.cwd(), 'data'),
  ];
  for (const dir of dirs) {
    for (const file of candidates) {
      const full = path.join(dir, file);
      if (fs.existsSync(full)) return full;
    }
  }
  throw new Error(`Required CSV file not found. Looked for: ${candidates.join(', ')}`);
}

function readCsv(filePath: string): Record<string, string>[] {
  const content = fs.readFileSync(filePath, 'utf-8');
  return parse(content, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: false,
  }) as Record<string, string>[];
}

const DEFAULT_CHECKLISTS: Record<OutletType, { label: string; helper: string }[]> = {
  'General Trade': [
    { label: 'Discuss previous month billing and order trend', helper: 'Compare recent months from the outlet brief' },
    { label: 'Check visible iPhone display and signage', helper: 'Verify counter visibility and branding condition' },
    { label: 'Identify stock gaps or slow-moving models', helper: 'Note models the retailer needs next' },
    { label: 'Review credit terms and payment status', helper: 'Note any verbal payment commitments (no invoice dues in CSV)' },
    { label: 'Confirm next order interest and follow-up date', helper: 'Record concrete action item if follow-up is needed' },
  ],
  'Mobile Specialist': [
    { label: 'Review previous month unit volume and model mix', helper: 'Check demand shift across price tiers' },
    { label: 'Check demo unit availability and placement', helper: 'Ensure demo counters are functional and prominent' },
    { label: 'Discuss active schemes and margin feedback', helper: 'Capture retailer pricing or competitor objections' },
    { label: 'Confirm credit days and payment follow-up', helper: 'Align on upcoming settlement schedule' },
    { label: 'Agree on stock replenishment order plan', helper: 'Record expected units and timeline' },
  ],
  'Premium Reseller': [
    { label: 'Review previous month sales value and flagship demand', helper: 'Focus on high-ASP models and retention' },
    { label: 'Audit display compliance with brand norms', helper: 'Check fixtures, lighting, and merchandising standard' },
    { label: 'Check accessory attachment and launch readiness', helper: 'Note promotional support required' },
    { label: 'Review account settlement timeline and credit terms', helper: 'Document any pending commercial discussions' },
    { label: 'Align on next-month purchase plan and action items', helper: 'Agree on owner-level commitments and dates' },
  ],
  'Multi-Yard': [
    { label: 'Review combined sales across branches/yards', helper: 'Confirm volume distribution by location' },
    { label: 'Verify recent dispatch receipt at each yard', helper: 'Check for delivery or stock allocation issues' },
    { label: 'Identify underperforming yards needing focus', helper: 'Capture branch-specific bottlenecks' },
    { label: 'Review credit terms and consolidated payment plan', helper: 'Note owner feedback on settlement cycles' },
    { label: 'Finalize multi-location order plan and next review', helper: 'Log follow-up items with due dates' },
  ],
};

export function seedChecklistsIfEmpty(db: Database.Database) {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM checklist_templates').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const insert = db.prepare(`
    INSERT INTO checklist_templates (outlet_type, item_order, label, helper_text, is_active)
    VALUES (?, ?, ?, ?, 1)
  `);

  const tx = db.transaction(() => {
    for (const [outletType, items] of Object.entries(DEFAULT_CHECKLISTS)) {
      items.slice(0, 5).forEach((item, idx) => {
        insert.run(outletType, idx + 1, item.label, item.helper);
      });
    }
  });
  tx();
}

export function seedDatabaseIfEmpty(db: Database.Database): { seeded: boolean; summary: string } {
  seedChecklistsIfEmpty(db);

  const bdmCount = db.prepare('SELECT COUNT(*) as cnt FROM bdms').get() as { cnt: number };
  const outletCount = db.prepare('SELECT COUNT(*) as cnt FROM outlets').get() as { cnt: number };
  if (bdmCount.cnt > 0 && outletCount.cnt > 0) {
    return { seeded: false, summary: `Database already initialized (${bdmCount.cnt} BDMs, ${outletCount.cnt} outlets)` };
  }

  const bdmsPath = resolveCsvPath(['bdms_1647e504.csv', 'bdms.csv']);
  const outletsPath = resolveCsvPath(['outlets_8b7abdd1.csv', 'outlets.csv']);
  const billingPath = resolveCsvPath(['billing-monthly_98215671.csv', 'billing-monthly.csv']);
  const visitsPath = resolveCsvPath(['visit-log_cdbf62ce.csv', 'visit-log.csv']);

  const bdmsRows = readCsv(bdmsPath);
  const outletsRows = readCsv(outletsPath);
  const billingRows = readCsv(billingPath);
  const visitsRows = readCsv(visitsPath);

  // Build BDM lookups
  const bdmByTerritory = new Map<string, string>();
  const bdmTerritoryByCode = new Map<string, string>();
  for (const b of bdmsRows) {
    const code = b['BDM Code'].trim();
    const territory = b['Territory'].trim();
    bdmByTerritory.set(territory, code);
    bdmTerritoryByCode.set(code, territory);
  }

  // Pre-compute historical visit counts per outlet per BDM (for inferred assignments!)
  const outletBdmCounts = new Map<string, Map<string, number>>();
  const sameDayCounts = new Map<string, number>();
  const timestampCounts = new Map<string, number>();

  for (const v of visitsRows) {
    const bdmCode = v['BDM Code'].trim();
    const outletCode = v['Outlet Code'].trim();
    const visitDate = normalizeDate(v['Visit Date']);
    const checkIn = v['Check In'].trim();

    if (!outletBdmCounts.has(outletCode)) {
      outletBdmCounts.set(outletCode, new Map());
    }
    const inner = outletBdmCounts.get(outletCode)!;
    inner.set(bdmCode, (inner.get(bdmCode) ?? 0) + 1);

    const sdKey = `${bdmCode}|${outletCode}|${visitDate}`;
    sameDayCounts.set(sdKey, (sameDayCounts.get(sdKey) ?? 0) + 1);

    if (checkIn) {
      const tsKey = `${bdmCode}|${visitDate}|${checkIn}`;
      timestampCounts.set(tsKey, (timestampCounts.get(tsKey) ?? 0) + 1);
    }
  }

  // Pre-compute shared GPS & possible duplicate flags (preserving every outlet!)
  const gpsGroups = new Map<string, string[]>();
  const nameOwnerTownGroups = new Map<string, string[]>();

  for (const o of outletsRows) {
    const code = o['Outlet Code'].trim();
    const latStr = o['Latitude'].trim();
    const lngStr = o['Longitude'].trim();
    const townNorm = normalizeTown(o['Town']);
    const nameClean = o['Outlet Name'].trim().toLowerCase().replace(/\s*-\s*branch$/i, '').trim();
    const ownerClean = o['Owner Name'].trim().toLowerCase();

    if (latStr && lngStr) {
      const gKey = `${latStr},${lngStr}`;
      if (!gpsGroups.has(gKey)) gpsGroups.set(gKey, []);
      gpsGroups.get(gKey)!.push(code);
    }
    if (nameClean && ownerClean) {
      const notKey = `${nameClean}|${ownerClean}|${townNorm}`;
      if (!nameOwnerTownGroups.has(notKey)) nameOwnerTownGroups.set(notKey, []);
      nameOwnerTownGroups.get(notKey)!.push(code);
    }
  }

  const outletNameLookup = new Map<string, string>();
  const outletTownLookup = new Map<string, string>();

  const tx = db.transaction(() => {
    const insertBdm = db.prepare(`
      INSERT OR REPLACE INTO bdms (bdm_code, name, territory, phone_clean, phone_raw, joined_date)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const b of bdmsRows) {
      const rawPhone = b['Phone'] ?? '';
      insertBdm.run(
        b['BDM Code'].trim(),
        b['Name'].trim(),
        b['Territory'].trim(),
        normalizePhone(rawPhone),
        rawPhone.trim() || null,
        normalizeDate(b['Joined']),
      );
    }

    const insertOutlet = db.prepare(`
      INSERT OR REPLACE INTO outlets (
        outlet_code, outlet_name, outlet_name_raw, type, town_normalized, town_raw,
        territory_bdm_code, assigned_bdm_code, historical_top_bdm_code, historical_top_bdm_share,
        historical_bdm_count, assignment_source, assignment_needs_review,
        owner_name, phone_clean, phone_raw, onboarded_date, onboarded_raw,
        credit_days, credit_days_raw, latitude, longitude,
        status_normalized, status_raw,
        is_possible_duplicate, has_shared_gps, duplicate_group_codes, duplicate_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const o of outletsRows) {
      const code = o['Outlet Code'].trim();
      const rawName = o['Outlet Name'] ?? '';
      const cleanName = rawName.trim() || `Unnamed Outlet (${code})`;
      const townRaw = o['Town'] ?? '';
      const townNorm = normalizeTown(townRaw);
      const territoryBdm = bdmByTerritory.get(townNorm) ?? bdmsRows[0]['BDM Code'].trim();

      outletNameLookup.set(code, cleanName);
      outletTownLookup.set(code, townNorm);

      // Historical visit-based BDM assignment suggestion
      const bdmMap = outletBdmCounts.get(code);
      let topBdm: string | null = null;
      let topShare: number | null = null;
      let bdmHistCount = 0;
      if (bdmMap && bdmMap.size > 0) {
        bdmHistCount = bdmMap.size;
        let total = 0;
        let bestCount = -1;
        for (const [bCode, cnt] of bdmMap.entries()) {
          total += cnt;
          if (cnt > bestCount || (cnt === bestCount && bCode === territoryBdm)) {
            bestCount = cnt;
            topBdm = bCode;
          }
        }
        topShare = total > 0 ? Math.round((bestCount / total) * 1000) / 10 : null;
      }

      let assignedBdm = territoryBdm;
      let assignmentSource = 'territory_confirmed';
      let needsReview = 0;

      if (!topBdm) {
        assignmentSource = 'territory_only_no_visits';
        needsReview = 1;
      } else if (topBdm !== territoryBdm) {
        assignedBdm = topBdm;
        assignmentSource = 'inferred_conflict';
        needsReview = 1;
      } else if (bdmHistCount > 1) {
        assignmentSource = 'inferred_multi_bdm';
        needsReview = 1;
      } else {
        assignmentSource = 'territory_confirmed';
        needsReview = 0;
      }

      // Duplicate & shared GPS flagging (never merge or delete!)
      const latStr = o['Latitude'].trim();
      const lngStr = o['Longitude'].trim();
      const lat = latStr ? parseFloat(latStr) : null;
      const lng = lngStr ? parseFloat(lngStr) : null;
      const gpsMatches = latStr && lngStr
        ? (gpsGroups.get(`${latStr},${lngStr}`) ?? []).filter((c) => c !== code)
        : [];
      const hasSharedGps = gpsMatches.length > 0 ? 1 : 0;

      const baseNameLower = rawName.trim().toLowerCase().replace(/\s*-\s*branch$/i, '').trim();
      const ownerLower = o['Owner Name'].trim().toLowerCase();
      const nameOwnerMatches = baseNameLower && ownerLower
        ? (nameOwnerTownGroups.get(`${baseNameLower}|${ownerLower}|${townNorm}`) ?? []).filter((c) => c !== code)
        : [];
      const isBranchLabel = /-\s*branch$/i.test(rawName.trim());
      const relatedSet = new Set<string>([...gpsMatches, ...nameOwnerMatches]);
      const isPossibleDuplicate = (hasSharedGps || nameOwnerMatches.length > 0 || isBranchLabel) ? 1 : 0;

      const noteParts: string[] = [];
      if (gpsMatches.length > 0) {
        noteParts.push(`Shares exact GPS coordinates with ${gpsMatches.join(', ')}`);
      }
      if (nameOwnerMatches.length > 0) {
        noteParts.push(`Same base name, owner & town as ${nameOwnerMatches.join(', ')}`);
      }
      if (isBranchLabel) {
        noteParts.push(`Name includes "- Branch" suffix`);
      }

      insertOutlet.run(
        code,
        cleanName,
        rawName || null,
        o['Type'].trim(),
        townNorm,
        townRaw.trim(),
        territoryBdm,
        assignedBdm,
        topBdm,
        topShare,
        bdmHistCount,
        assignmentSource,
        needsReview,
        o['Owner Name'].trim(),
        normalizePhone(o['Phone'] ?? ''),
        (o['Phone'] ?? '').trim() || null,
        normalizeDate(o['Onboarded'] ?? ''),
        (o['Onboarded'] ?? '').trim() || null,
        normalizeCreditDays(o['Credit Days'] ?? ''),
        (o['Credit Days'] ?? '').trim() || null,
        lat,
        lng,
        normalizeStatus(o['Status'] ?? ''),
        (o['Status'] ?? '').trim() || null,
        isPossibleDuplicate,
        hasSharedGps,
        relatedSet.size > 0 ? JSON.stringify(Array.from(relatedSet).sort()) : null,
        noteParts.length > 0 ? noteParts.join(' · ') : null,
      );
    }

    const insertBilling = db.prepare(`
      INSERT OR REPLACE INTO monthly_billing (outlet_code, month, units, value)
      VALUES (?, ?, ?, ?)
    `);
    for (const r of billingRows) {
      insertBilling.run(
        r['Outlet Code'].trim(),
        r['Month'].trim(),
        parseInt(r['Units'].trim(), 10) || 0,
        parseInt(r['Value'].trim(), 10) || 0,
      );
    }

    const insertVisit = db.prepare(`
      INSERT OR REPLACE INTO historical_visits (
        visit_id, bdm_code, bdm_name, outlet_code, outlet_name, outlet_name_raw,
        visit_date, visit_date_raw, check_in_time, duration_mins,
        purpose_normalized, purpose_raw, remarks,
        is_cross_territory, is_suspicious_time, has_remark_duration_conflict,
        is_duplicate_same_day, has_timestamp_collision
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const v of visitsRows) {
      const bdmCode = v['BDM Code'].trim();
      const outletCode = v['Outlet Code'].trim();
      const rawOutletName = v['Outlet Name'] ?? '';
      const resolvedOutletName = rawOutletName.trim() || outletNameLookup.get(outletCode) || outletCode;
      const visitDateRaw = v['Visit Date'].trim();
      const visitDate = normalizeDate(visitDateRaw);
      const checkIn = v['Check In'].trim() || null;
      const durRaw = v['Duration (mins)'].trim();
      const dur = durRaw ? parseInt(durRaw, 10) : null;
      const purposeRaw = v['Purpose'].trim();
      const remarks = v['Remarks'].trim() || null;

      const isCrossTerritory = bdmTerritoryByCode.get(bdmCode) !== outletTownLookup.get(outletCode) ? 1 : 0;

      let isSuspiciousTime = 0;
      if (checkIn) {
        const hourMatch = checkIn.match(/^(\d{1,2}):/);
        if (hourMatch) {
          const hour = parseInt(hourMatch[1], 10);
          if (hour < 6 || hour >= 22) isSuspiciousTime = 1;
        }
      }

      const lowerRemark = (remarks ?? '').toLowerCase();
      const hasRemarkConflict =
        (lowerRemark === 'shop closed' || lowerRemark === 'owner not available') &&
        dur !== null && dur >= 5
          ? 1
          : 0;

      const isDupSameDay = (sameDayCounts.get(`${bdmCode}|${outletCode}|${visitDate}`) ?? 0) > 1 ? 1 : 0;
      const hasTsCollision = checkIn && (timestampCounts.get(`${bdmCode}|${visitDate}|${checkIn}`) ?? 0) > 1 ? 1 : 0;

      insertVisit.run(
        v['Visit ID'].trim(),
        bdmCode,
        v['BDM Name'].trim(),
        outletCode,
        resolvedOutletName,
        rawOutletName || null,
        visitDate,
        visitDateRaw,
        checkIn,
        dur,
        normalizePurpose(purposeRaw),
        purposeRaw || null,
        remarks,
        isCrossTerritory,
        isSuspiciousTime,
        hasRemarkConflict,
        isDupSameDay,
        hasTsCollision,
      );
    }
  });

  tx();

  return {
    seeded: true,
    summary: `Imported ${bdmsRows.length} BDMs, ${outletsRows.length} outlets, ${billingRows.length} billing rows, and ${visitsRows.length} historical visits into SQLite.`,
  };
}
