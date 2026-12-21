# AI Usage Log

## Overview

This document provides an honest, technically accurate record of how AI assistance was used while designing, building, debugging, and verifying **FieldPulse TN — BDM Field Visit Management System**. It is intended to clarify where AI accelerated execution, where AI produced real errors, how outputs were independently verified, and which engineering decisions remained under human oversight.

The application itself does **not** call any AI or LLM APIs at runtime. All analytics, outlet prioritisation rules, duplicate flags, billing trends, and field visit workflows execute deterministically using SQLite, Express, TypeScript, and React.

---

## AI Tools Used

- **Google AI Studio Build (Gemini coding assistant):** Used interactively inside the development environment to help write Python data-exploration scripts, draft the application architecture and SQLite schema, generate and refine Express API routes and React/TypeScript UI components, implement Framer Motion transitions and Recharts visualisations, debug issues, and update documentation.
- **No other external AI tools were used.** Standard non-AI developer tools (Python 3, Node.js, npm, TypeScript compiler `tsc`, Vite, and SQLite) were used to inspect CSV data, run builds, and execute API/database verification checks. *(Note: `@google/genai` remains in `package.json` from the initial starter template but is unused by the application.)*

---

## How AI Was Used

### Dataset Analysis
- Assisted in writing local Python scripts to inspect row counts, missing values, formatting inconsistencies, shared GPS coordinates, status-vs-billing mismatches, and visit-log anomalies across all four provided CSV datasets (`bdms.csv`, `outlets.csv`, `billing-monthly.csv`, and `visit-log.csv`).
- Helped summarise actual dataset constraints before coding — including confirming that `outlets.csv` lacks a `BDM Code` column, `billing-monthly.csv` contains no SKU-level names or overdue invoice balances, and `visit-log.csv` has no planned-visit schedule.

### Architecture and Database Design
- Assisted in structuring a single-root full-stack workspace running **Express + Vite + TypeScript + SQLite (`better-sqlite3`)** with `npm run dev` serving both the API and frontend on port `3000`.
- Helped design normalised SQLite tables (`bdms`, `outlets`, `monthly_billing`, `historical_visits`, `checklist_templates`, `visits`, `visit_checklist_responses`, `visit_action_items`, and `bdm_preferences`) that preserve raw original CSV columns alongside cleaned fields and strictly separate historical CSV records from newly created application visits.

### Frontend Development
- Generated and iteratively refined React 19 + Tailwind CSS v4 pages across the application (`BdmDashboardPage`, `VisitWorkflowPage`, `OutletsPage`, `OutletDetailPage`, `VisitsLogPage`, `ActionItemsPage`, `ManagementDashboardPage`, `DataQualityPage`, and `ChecklistTemplatesPage`).
- Assisted in implementing reusable UI primitives (`src/components/ui/`), subtle Framer Motion animations respecting `prefers-reduced-motion`, skeleton loaders, count-up KPI numbers, mobile-friendly sticky visit controls, and Recharts visualisations (monthly billing combination chart, clickable outlet status chart, and territory/type breakdowns).

### Backend Development
- Implemented the automated first-run CSV importer and normaliser (`server/seed.ts`), schema initialisation (`server/db.ts`), Zod-validated REST API routes (`server/routes.ts`), and server-side analytics module (`server/analytics.ts`).
- Helped build endpoints for outlet filtering/pagination, reviewed BDM assignment overrides, checklist template editing (capped at 5 items per outlet type), visit check-in/draft save/check-out/discard, action-item tracking, data-quality review, and filtered management analytics (`GET /api/management/summary?bdm=...&type=...`).

### Business Logic
- Assisted in translating business rules into transparent, deterministic TypeScript logic:
  - Inferred BDM assignments combining normalized town-to-territory matching with historical visit share, flagging conflicts, multi-BDM history, and unvisited outlets (`47` flagged for review).
  - Mutually exclusive billing classifications (`All 6 Months`, `Active Recent`, `Dropped in Jul`, `Stopped Billing`, `No Billing Recorded`).
  - Rule-based outlet prioritisation (`High`, `Medium`, `Standard`) with explicit human-readable reason strings.
  - Dynamic rule-based Management Overview insights computed from actual filtered SQLite records rather than hardcoded text.
  - Retention formula using explicit denominators (`active_outlets_jul ÷ active_outlets_feb`).

### Debugging
- Helped diagnose and fix data-inspection truncation, an overly broad duplicate-detection heuristic, a backend pagination cap that silently truncated full-list API requests, and frontend pages that ignored URL query parameters during drill-down navigation.

### Testing and Documentation
- Assisted in writing read-only Python reconciliation scripts against SQLite and the live local Express API (`localhost:3000`), running TypeScript checks (`tsc --noEmit`) and Vite production builds (`vite build`), and updating project documentation (`README.md` and `AI-USAGE.md`).

---

## Real Issues Caught and Corrected

### 1. Overly Broad Duplicate-Outlet Detection (`245` Noisy Records → `46` High-Signal Records)
- **What the initial AI-generated logic did incorrectly:** The first version of `server/seed.ts` flagged any two outlets that shared the same `(Owner Name, Town)` tuple as possible duplicates.
- **Why matching owner names and towns was unreliable:** In the Tamil Nadu dataset, common Indian owner names legitimately repeat across unrelated retail shops within the same town. Pairing outlets solely on `(Owner Name, Town)` generated large numbers of false positives and overwhelmed the Data Quality Review queue, obscuring genuine duplicate and branch records.
- **How independent verification identified the problem:** During the initial SQLite smoke test and row-count inspection, the duplicate-review flag count came back at **245 outlets** (~30% of the entire 820-outlet network), which was far higher than expected from the actual dataset anomalies identified earlier (20 shared-GPS pairs and the `OA0798`–`OA0820` tail entries).
- **How the logic was corrected:** The matching rule in `server/seed.ts` was tightened to flag an outlet as a possible duplicate **only** when at least one high-signal condition holds:
  1. Exact shared GPS coordinates (`Latitude,Longitude`) with another outlet code.
  2. Matching normalised `(base outlet name without "- Branch" suffix, owner name, normalised town)` with another outlet code.
  3. An explicit `"- Branch"` suffix in the outlet name.
- **Resulting improvement:** Re-seeding and re-verifying against SQLite reduced the flagged duplicate queue from **245 noisy records to 46 high-signal records** while still preserving all `820` unique outlet IDs and flagging **23 of 23 (100%)** of the `OA0798`–`OA0820` tail entries alongside all **40 outlets (20 pairs)** sharing exact GPS coordinates.

### 2. Truncated Dataset Analysis Output During Step 1
- **What happened:** The initial Python dataset-inspection script printed too much output at once, truncating the first **1,407 bytes** — hiding missing-value counts for `bdms.csv` and `outlets.csv`, as well as the single never-visited outlet code.
- **How it was caught and fixed:** Noticed the missing header output and ran a compact follow-up Python script that printed untruncated counts directly, confirming `OA0807` (*Muthu Digital - Branch*, Coimbatore) as the only outlet with zero historical visits.

### 3. `/api/outlets` Pagination Cap Silently Truncating Large Requests
- **What happened:** Client-side callers requesting `pageSize=1000` to fetch all `820` outlets were silently capped at `200` rows in `server/routes.ts`.
- **How it was fixed:** Raised the server-side `pageSize` maximum from `200` to `1000` and restarted the dev server so outlet-level requests return the full `820` records accurately.

### 4. Drill-Down Links Dropping Query-Parameter Filters
- **What happened:** `OutletsPage.tsx`, `VisitsLogPage.tsx`, and `ActionItemsPage.tsx` did not initially read URL query parameters (`?billing=`, `?bdm=`, `?type=`, `?priority=`, `?status=`), causing clickable KPIs and chart links from the dashboards to land on unfiltered lists.
- **How it was fixed:** Wired `useSearchParams()` in those pages and added the `billing=Billed in Jul` filter on both backend and frontend so dashboard drill-downs match the clicked metrics exactly.

---

## Independent Verification and Testing

The table below distinguishes checks that were actually executed and confirmed against live data from items that remain pending manual/device verification.

| Area | Status | What Was Actually Checked |
| :--- | :--- | :--- |
| **CSV record counts vs. SQLite** | **Verified** | Read-only SQLite check (`data/bdm_field_visits.sqlite`) confirmed: `bdms` = **12**, `outlets` = **820**, `monthly_billing` = **2,142**, `historical_visits` = **5,904**, `checklist_templates` = **20** (4 outlet types × 5 items), `visits` = **0** (clean start), `visit_action_items` = **0**. |
| **Billing calculations & reconciliation** | **Verified** | Python script checked `GET /api/management/summary` against summed `GET /api/outlets?pageSize=1000` records for statewide, `BDM001`, `Mobile Specialist`, and combined (`BDM001` + `Mobile Specialist`) queries. Confirmed exact matches: statewide 6m billing = `₹2,000,369,000`, Feb active = **457**, Jul active = **279** (**61.1%** retention), stopped after Apr = **200** (`₹65,847,000` prior 6m billing), dropped in Jul = **13**, no billing recorded = **328**. Verified the 5 mutually exclusive billing buckets sum to **820** and `monthly_trend` sums equal `total_value_6m` and `total_units_6m`. |
| **BDM–outlet relationships** | **Verified** | Verified all 12 BDMs sum to **820** assigned outlets, **457** Feb-active, **279** Jul-active, **200** stopped, **328** never-billed, and **5,904** historical visits. Confirmed **47** uncertain/multi-BDM/unvisited assignments remain flagged (`assignment_needs_review = 1`). |
| **Duplicate detection** | **Verified** | Confirmed directly in SQLite after tightening `server/seed.ts`: `is_possible_duplicate = 1` dropped from **245** to **46**; `has_shared_gps = 1` = **40** (20 pairs); `OA0798`–`OA0820` tail = **23 / 23** flagged; zero outlet rows merged or deleted. |
| **Production build & static checks** | **Verified** | Executed `npm run lint` (`tsc --noEmit`) and `vite build` (`compile_applet`); both completed with zero errors. Dev server restarted cleanly and responded on `http://localhost:3000`. |
| **Visit check-in and check-out workflow** | **Pending manual QA** | Route schemas (`POST /api/visits/checkin`, `PATCH /api/visits/:id`, `POST /api/visits/:id/checkout`, `DELETE /api/visits/:id`) and UI logic are implemented and compiled, and the database is kept in a clean state (`0` new app visits). Full manual end-to-end click-through testing across all four outlet types with saved action items and discard flows should be completed before evaluation/rollout. |
| **Visit duration calculations** | **Pending manual QA** | Server-side duration calculation on check-out is implemented in `server/routes.ts`, but live multi-minute end-to-end verification across browser sessions, draft reloads, and midnight edge cases has not yet been executed and recorded. |
| **GPS permission handling** | **Pending real-device testing** | Three honest states (`captured`, `unavailable`, `denied`) are wired via the Browser Geolocation API with distance-to-outlet calculation. Physical mobile testing (Android/iOS Chrome/Safari) for denied permissions, poor indoor signal, and outdoor coordinate accuracy remains pending. |

---

## Human Oversight and Engineering Decisions

AI was used as an implementation and analysis accelerator, not as an autonomous decision-maker. All domain framing, trade-offs, prioritisation of the 2-day MVP scope, and acceptance of outputs remained human responsibilities:

- **Scope and MVP direction:** The developer explicitly requested and enforced adjustments to the initial dataset approach — preserving duplicate-looking outlets, using visit history only to *suggest* missing BDM assignments, capping configurable checklists at 5 items per actual outlet type, treating GPS as supporting evidence, keeping historical and new visits separate, and keeping the architecture simple to run locally.
- **Validation over blind acceptance:** Generated heuristics and numbers were not trusted solely because code compiled; independent SQLite queries and API reconciliation checks caught real flaws (such as the `245`-record duplicate over-flagging bug and the `pageSize=200` cap).
- **Deliberate engineering guardrails preserved throughout:**
  1. **No fabricated business data:** Missing dataset concepts (overdue invoice payment dues, SKU/model names, planned-visit schedules) were never invented or mocked. Historical visits are never labelled "missed", and zero-billing outlets (`328`) are never assumed permanently closed.
  2. **No automatic deletion or merging of duplicate-looking outlets:** All `820` unique `Outlet Code`s (`OA0001`–`OA0820`) remain preserved as distinct records; potential duplicates and shared-GPS pairs are flagged and cross-linked for human review.
  3. **GPS treated strictly as supporting evidence:** Because `40` outlets share exact GPS coordinate pairs (and mobile signal varies indoors), GPS capture is never used as absolute proof of visiting a specific outlet.
  4. **Strict separation of historical vs. new visits:** Original CSV records (`5,904` rows) live exclusively in `historical_visits` with trust/anomaly flags; newly captured field visits live separately in `visits`, `visit_checklist_responses`, and `visit_action_items`.

---

## Limitations and Lessons Learned

- **Heuristics require sanity checks against domain data:** AI quickly produced plausible-looking duplicate-detection code (`(Owner Name, Town)`), but did not catch the high false-positive rate until numeric verification revealed `245` flagged outlets. Checking aggregate distributions immediately after writing data rules is essential.
- **Large console outputs hide real findings:** Truncated script output masked early missing-value counts and `OA0807`. Compact, targeted assertions are far safer than dumping raw logs.
- **Honest gap labelling builds more trust than synthetic perfection:** Leaving `visits` clean at `0`, explicitly labelling missing CSV columns (no overdue dues, no planned schedules, no SKUs), and documenting pending manual/device QA prevents overstating readiness.
- **Key known MVP limitations:**
  - Uses a BDM profile switcher rather than full user authentication / role-based access control (RBAC).
  - Historical visit timestamps contain anomalies preserved with flags rather than overwritten.
  - Real-device field testing (mobile GPS permissions, offline/flaky networks) and manual end-to-end visit workflow testing remain pending prior to production deployment.
