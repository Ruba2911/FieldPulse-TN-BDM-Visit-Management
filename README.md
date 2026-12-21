# FieldPulse TN — BDM Field Visit Management System

A full-stack web application for managing Business Development Manager (BDM) field visits across Tamil Nadu's Apple iPhone retail distribution network (820 retail outlets, 12 BDMs, 6 months of billing, and 3 months of historical visit logs).

The application prioritises the **BDM field visit workflow** (select outlet → review sales brief → check in with supporting GPS evidence → complete a configurable outlet-type checklist → record discussion notes & action items → check out with computed duration) while giving management clear visibility into billing drops, territory performance, and data-quality flags.

---

## Quick Start (Runs Locally in Under 5 Minutes)

### Prerequisites
- Node.js 20+ (tested on Node v22)
- npm 10+

### Run Commands
```bash
npm install
npm run dev
```

Open **`http://localhost:3000`** in your browser.

On the **first startup**, the server automatically:
1. Creates the SQLite database file at `data/bdm_field_visits.sqlite`.
2. Imports all four CSV datasets (`bdms`, `outlets`, `billing-monthly`, `visit-log`) with safe normalization while preserving raw original columns.
3. Seeds configurable checklist templates for all four real outlet types (`General Trade`, `Mobile Specialist`, `Premium Reseller`, `Multi-Yard`), strictly capped at **5 items each**.

### Production Build
```bash
npm run build
npm start
```

---

## Project Folder Structure

```text
├── public/assets/aistudio/     # Uploaded source CSV files (auto-imported on first run)
├── data/                       # Created automatically: bdm_field_visits.sqlite
├── server/
│   ├── db.ts                   # SQLite connection & table schema initialization
│   ├── seed.ts                 # CSV parser, data normalizer, duplicate & anomaly flagger
│   ├── analytics.ts            # Rule-based outlet prioritisation & management aggregations
│   └── routes.ts               # REST API endpoints with Zod validation
├── server.ts                   # Express + Vite middleware entry point (port 3000)
├── src/
│   ├── shared/types.ts         # Shared TypeScript interfaces for client & server
│   ├── lib/                    # API client & INR/date/distance/GPS formatters
│   ├── context/BdmContext.tsx  # Active BDM profile switcher & draft-visit tracker
│   ├── components/Layout.tsx   # Responsive sidebar workspace layout
│   ├── pages/
│   │   ├── BdmDashboardPage.tsx        # Default home: prioritised outlet queue for BDM
│   │   ├── VisitWorkflowPage.tsx       # Core check-in → checklist → notes → check-out flow
│   │   ├── OutletsPage.tsx             # Search/filter/paginate all 820 preserved outlets
│   │   ├── OutletDetailPage.tsx        # Sales chart, new vs historical visits, linked dups
│   │   ├── VisitsLogPage.tsx           # Separate tabs: new app visits vs CSV logs
│   │   ├── ActionItemsPage.tsx         # Follow-up task tracker
│   │   ├── ManagementDashboardPage.tsx # Executive billing trend & BDM summary
│   │   ├── DataQualityPage.tsx         # Duplicate, shared-GPS, assignment & status review
│   │   └── ChecklistTemplatesPage.tsx  # Editable outlet-type checklists (max 5 items)
│   ├── App.tsx                 # React Router wiring
│   └── index.css               # Tailwind CSS v4 styles & typography
├── README.md
└── AI-USAGE.md
```

---

## Key Design Decisions

1. **Duplicate-looking outlets are never merged or deleted**: All 820 `Outlet Code`s (`OA0001`–`OA0820`) remain separate records. Exact shared GPS coordinates (20 pairs / 40 outlets) and matching `(base name, owner, town)` / `- Branch` outlets (46 flagged outlets total) are linked for review.
2. **Inferred BDM assignments**: `outlets.csv` has no `BDM Code` column. The importer links normalized `Town` to `bdms.Territory`, cross-checks against historical visit logs, and flags multi-BDM / never-visited outlets (`47` flagged) for management review in **Data Quality Review**.
3. **GPS is supporting evidence only**: Check-in uses the Browser Geolocation API and records one of three honest states: `GPS captured`, `GPS unavailable`, or `Location permission denied`. Because multiple outlets can share exact GPS coordinates, GPS alone never labels a visit "Verified".
4. **Configurable outlet-type checklists (max 5 items)**: Each of the four actual outlet types has its own editable template enforced on both the frontend and backend API (`1–5` items). Visits store a snapshot of the checklist labels used at check-in.
5. **Historical vs. new visits separated**: `historical_visits` stores the original 5,904 CSV records with anomaly flags (`is_suspicious_time`, `has_remark_duration_conflict`, `is_cross_territory`, `is_duplicate_same_day`, `has_timestamp_collision`). New field visits live strictly in `visits`, `visit_checklist_responses`, and `visit_action_items`.

---

## Main API Endpoints

- `GET /api/health` — Database status & outlet count
- `GET /api/bdms` — List all 12 BDMs
- `GET /api/outlets` — Filter, search, sort, and paginate all 820 outlets
- `GET /api/outlets/:code` — Full outlet detail (billing, historical & new visits, BDM history, related outlets)
- `PATCH /api/outlets/:code/assignment` — Save reviewed BDM assignment override
- `GET /api/checklists` & `PUT /api/checklists/:outletType` — Manage 1–5 item checklists per type
- `POST /api/visits/checkin` — Start new visit & snapshot outlet-type checklist
- `PATCH /api/visits/:id` — Save draft checklist, notes, or retry GPS
- `POST /api/visits/:id/checkout` — Compute duration, persist action items, complete visit
- `DELETE /api/visits/:id` — Discard an in-progress draft visit
- `GET /api/historical-visits` — Paginated historical CSV visits with trust anomaly filters
- `GET/POST/PATCH /api/action-items` — Create, filter, and complete follow-up tasks
- `GET /api/management/summary` — KPIs, monthly billing vs active outlets, BDM summary
- `GET /api/data-quality` — Duplicates, shared GPS pairs, assignment queue, status mismatches

---

## Known Data Limitations (Honest Gaps)
- **No overdue/invoice payment balances** exist in the uploaded CSVs (only `Credit Days`). Payment discussions are captured manually during visits.
- **No planned-visit schedule** exists, so historical visits are never labelled "missed".
- **No SKU/model names** exist in `billing-monthly.csv` (only monthly units and INR value).
- **Non-billing outlets (328)** are labelled "No billing recorded (Feb–Jul 2026)" and are never assumed permanently closed.
