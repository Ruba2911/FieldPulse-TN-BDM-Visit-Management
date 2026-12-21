import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = process.env.DB_PATH?.trim()
  ? path.resolve(process.env.DB_PATH.trim())
  : path.join(DEFAULT_DATA_DIR, 'bdm_field_visits.sqlite');

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  const dbDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initSchema(db);
  dbInstance = db;
  return db;
}

export function getDbPath(): string {
  return DB_PATH;
}

function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bdms (
      bdm_code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      territory TEXT NOT NULL UNIQUE,
      phone_clean TEXT,
      phone_raw TEXT,
      joined_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outlets (
      outlet_code TEXT PRIMARY KEY,
      outlet_name TEXT NOT NULL,
      outlet_name_raw TEXT,
      type TEXT NOT NULL,
      town_normalized TEXT NOT NULL,
      town_raw TEXT NOT NULL,
      territory_bdm_code TEXT NOT NULL,
      assigned_bdm_code TEXT NOT NULL,
      historical_top_bdm_code TEXT,
      historical_top_bdm_share REAL,
      historical_bdm_count INTEGER NOT NULL DEFAULT 0,
      assignment_source TEXT NOT NULL,
      assignment_needs_review INTEGER NOT NULL DEFAULT 0,
      owner_name TEXT NOT NULL,
      phone_clean TEXT,
      phone_raw TEXT,
      onboarded_date TEXT NOT NULL,
      onboarded_raw TEXT,
      credit_days INTEGER,
      credit_days_raw TEXT,
      latitude REAL,
      longitude REAL,
      status_normalized TEXT NOT NULL,
      status_raw TEXT,
      is_possible_duplicate INTEGER NOT NULL DEFAULT 0,
      has_shared_gps INTEGER NOT NULL DEFAULT 0,
      duplicate_group_codes TEXT,
      duplicate_notes TEXT,
      FOREIGN KEY (territory_bdm_code) REFERENCES bdms(bdm_code),
      FOREIGN KEY (assigned_bdm_code) REFERENCES bdms(bdm_code)
    );

    CREATE TABLE IF NOT EXISTS monthly_billing (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      outlet_code TEXT NOT NULL,
      month TEXT NOT NULL,
      units INTEGER NOT NULL,
      value INTEGER NOT NULL,
      UNIQUE (outlet_code, month),
      FOREIGN KEY (outlet_code) REFERENCES outlets(outlet_code)
    );

    CREATE INDEX IF NOT EXISTS idx_billing_outlet ON monthly_billing(outlet_code);
    CREATE INDEX IF NOT EXISTS idx_billing_month ON monthly_billing(month);

    CREATE TABLE IF NOT EXISTS historical_visits (
      visit_id TEXT PRIMARY KEY,
      bdm_code TEXT NOT NULL,
      bdm_name TEXT NOT NULL,
      outlet_code TEXT NOT NULL,
      outlet_name TEXT NOT NULL,
      outlet_name_raw TEXT,
      visit_date TEXT NOT NULL,
      visit_date_raw TEXT NOT NULL,
      check_in_time TEXT,
      duration_mins INTEGER,
      purpose_normalized TEXT NOT NULL,
      purpose_raw TEXT,
      remarks TEXT,
      is_cross_territory INTEGER NOT NULL DEFAULT 0,
      is_suspicious_time INTEGER NOT NULL DEFAULT 0,
      has_remark_duration_conflict INTEGER NOT NULL DEFAULT 0,
      is_duplicate_same_day INTEGER NOT NULL DEFAULT 0,
      has_timestamp_collision INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (bdm_code) REFERENCES bdms(bdm_code),
      FOREIGN KEY (outlet_code) REFERENCES outlets(outlet_code)
    );

    CREATE INDEX IF NOT EXISTS idx_hist_visits_outlet ON historical_visits(outlet_code);
    CREATE INDEX IF NOT EXISTS idx_hist_visits_bdm ON historical_visits(bdm_code);
    CREATE INDEX IF NOT EXISTS idx_hist_visits_date ON historical_visits(visit_date);

    CREATE TABLE IF NOT EXISTS checklist_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      outlet_type TEXT NOT NULL,
      item_order INTEGER NOT NULL,
      label TEXT NOT NULL,
      helper_text TEXT,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_checklist_type ON checklist_templates(outlet_type, is_active, item_order);

    CREATE TABLE IF NOT EXISTS visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bdm_code TEXT NOT NULL,
      outlet_code TEXT NOT NULL,
      purpose TEXT NOT NULL,
      check_in_at TEXT NOT NULL,
      check_out_at TEXT,
      duration_mins INTEGER,
      gps_status TEXT NOT NULL DEFAULT 'unavailable',
      gps_lat REAL,
      gps_lng REAL,
      gps_accuracy_m REAL,
      distance_to_outlet_m REAL,
      gps_note TEXT,
      sales_discussion TEXT NOT NULL DEFAULT '',
      issues_noted TEXT NOT NULL DEFAULT '',
      payment_discussion TEXT NOT NULL DEFAULT '',
      next_order_plan TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      outcome_status TEXT NOT NULL DEFAULT 'in_progress',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (bdm_code) REFERENCES bdms(bdm_code),
      FOREIGN KEY (outlet_code) REFERENCES outlets(outlet_code)
    );

    CREATE INDEX IF NOT EXISTS idx_visits_bdm ON visits(bdm_code);
    CREATE INDEX IF NOT EXISTS idx_visits_outlet ON visits(outlet_code);
    CREATE INDEX IF NOT EXISTS idx_visits_status ON visits(outcome_status);

    CREATE TABLE IF NOT EXISTS visit_checklist_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visit_id INTEGER NOT NULL,
      template_item_id INTEGER,
      item_order INTEGER NOT NULL,
      label_snapshot TEXT NOT NULL,
      checked INTEGER NOT NULL DEFAULT 0,
      remark TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE CASCADE,
      FOREIGN KEY (template_item_id) REFERENCES checklist_templates(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vcr_visit ON visit_checklist_responses(visit_id);

    CREATE TABLE IF NOT EXISTS visit_action_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visit_id INTEGER,
      outlet_code TEXT NOT NULL,
      assigned_bdm_code TEXT NOT NULL,
      description TEXT NOT NULL,
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL,
      completed_at TEXT,
      FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE SET NULL,
      FOREIGN KEY (outlet_code) REFERENCES outlets(outlet_code),
      FOREIGN KEY (assigned_bdm_code) REFERENCES bdms(bdm_code)
    );

    CREATE INDEX IF NOT EXISTS idx_action_items_status ON visit_action_items(status);
    CREATE INDEX IF NOT EXISTS idx_action_items_bdm ON visit_action_items(assigned_bdm_code);
    CREATE INDEX IF NOT EXISTS idx_action_items_outlet ON visit_action_items(outlet_code);

    CREATE TABLE IF NOT EXISTS bdm_preferences (
      bdm_code TEXT PRIMARY KEY,
      daily_visit_target INTEGER NOT NULL DEFAULT 6,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (bdm_code) REFERENCES bdms(bdm_code) ON DELETE CASCADE
    );
  `);
}
