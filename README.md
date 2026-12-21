# FieldPulse TN
### BDM Field Visit Management System

**A Data-Driven Field Operations & Retail Outlet Management Platform for Tamil Nadu**

FieldPulse TN is a full-stack web application designed to streamline Business Development Manager (BDM) field operations across an Apple iPhone retail distribution network in Tamil Nadu.

The platform enables BDMs to manage outlet visits, monitor billing performance, capture visit evidence, record business discussions and track follow-up activities. It also provides management with visibility into outlet retention, territory performance, BDM productivity and data quality.

Unlike conventional visit-tracking systems, FieldPulse TN prioritises the **BDM's field experience**, ensuring that visit reporting becomes a useful business activity rather than an administrative burden.

### Live Deployment

| Service | URL | Description |
|---|---|---|
| **Frontend (Vercel)** | https://field-pulse-tn-bdm-visit-management-roan.vercel.app | React + Vite web application (BDM workspace, visit workflow, management dashboard, data-quality review). |
| **Backend API (Render)** | https://fieldpulse-tn-bdm-visit-management.onrender.com | Express + TypeScript + SQLite REST API powering outlet analytics, visit logging, and checklist management. |
| **API Health Check** | https://fieldpulse-tn-bdm-visit-management.onrender.com/api/health | Confirms backend availability and seeded outlet count (`820`). |

---

### Screenshots

#### BDM Dashboard
Personalised field workspace showing daily activity progress against the configurable target, 5 clickable KPI cards, prioritised outlet queue with discussion prompts, and Today's Visit Timeline.

![BDM Dashboard](./docs/screenshots/01-bdm-dashboard.png)

#### Start Visit Workflow
Five-stage visit tracker with outlet selection, sales brief, billing history chart, visit purpose picker, and supporting GPS check-in controls.

![Start Visit Workflow](./docs/screenshots/02-visit-workflow.png)

#### Management Overview (BI Dashboard)
Live filterable analytics across Tamil Nadu: primary & secondary KPIs, rule-based business insights, monthly billing value vs. active outlet trend, clickable mutually exclusive outlet status breakdown, sortable territory rankings, and outlet type share.

![Management Overview](./docs/screenshots/03-management-overview.png)

#### Outlets Directory
Searchable, filterable directory preserving all 820 retail outlet codes with billing status tags, BDM assignment source, priority tier, and quick visit initiation.

![Outlets Directory](./docs/screenshots/04-outlets-directory.png)

#### Outlet Profile & Billing History
Account health strip, 6-month billing trend chart, BDM visit history breakdown, and separate source-tagged visit timeline.

![Outlet Profile](./docs/screenshots/05-outlet-detail.png)

#### Data Quality Review
Non-destructive review queue highlighting 46 possible duplicates (including 40 outlets sharing exact GPS pairs), 47 inferred/multi-BDM assignments, 274 status-vs-billing mismatches, and historical visit anomalies.

![Data Quality Review](./docs/screenshots/06-data-quality.png)

---

## 1. Business Context

The application is designed around the following business environment:

| Business Metric | Dataset |
|---|---:|
| Total Retail Outlets | 820 |
| Business Development Managers | 12 |
| Monthly Billing Records | 2,142 |
| Historical Visit Records | 5,904 |
| Billing History | 6 Months |
| Historical Visit Period | 3 Months |
| Outlet Types | 4 |

### The Business Problem

The existing manual visit-reporting process provides limited visibility into actual field operations.

Management faces challenges in:

- Identifying whether assigned outlets are being visited.
- Understanding outlet-level billing performance.
- Identifying previously active outlets that have stopped billing.
- Evaluating BDM field activity and territory coverage.
- Distinguishing between nearby outlets sharing the same GPS coordinates.
- Tracking business discussions and agreed follow-up actions.
- Identifying inconsistencies in historical visit records.

### Proposed Solution

FieldPulse TN provides a centralised platform that connects outlet information, billing history, historical visits and newly recorded field activities.

The system combines operational workflows with data-driven business insights to help BDMs make better field decisions and enable management to monitor business performance.

---

## 2. Key Features

### A. BDM Field Workspace

Designed primarily for mobile-friendly field operations.

- BDM-specific dashboard and territory selection.
- Configurable daily visit target with live progress indicator.
- Assigned outlet listing with priority queue and recommended discussion points.
- Search, filtering and pagination.
- Outlet profiles with billing history.
- Historical and newly recorded visit tracking.
- Chronological Today's Visit Timeline that updates after visit completion.

### B. Smart Outlet Prioritisation

A rule-based prioritisation engine identifies outlets requiring business attention.

Priority classification considers:

- Recent billing activity.
- Billing decline.
- Previously active but currently non-billing outlets.
- Historical visit recency.
- Pending follow-up actions.
- Master-status vs. billing mismatches.

Priority categories:

| Priority | Description |
|---|---|
| High | Significant billing decline, stopped billing, or compounded risk signals |
| Medium | Irregular billing, drop-offs, unvisited accounts, or pending follow-ups |
| Standard | Consistent billing and no identified urgent issue |

All recommendations are based on available business records and transparent rules rather than fabricated predictions.

### C. Outlet Management

Provides a consolidated view of all retail outlets.

- Outlet identification and profile information (table and card views).
- Territory and BDM assignment.
- Outlet-type classification.
- Monthly billing history.
- Billing trend visualisation.
- Historical visit records.
- Related duplicate-looking outlet references.
- Suggested discussion points based on actual billing trends.

### D. BDM Visit Management

The core operational module follows a structured workflow:

**1. Select Outlet**

Select an assigned outlet from the prioritised outlet list.

**2. Review Sales Brief**

Review billing trends, recent performance and previous visit information.

**3. Check-In**

- Capture check-in date and time.
- Request browser GPS permission.
- Store available latitude and longitude.
- Record GPS evidence status.

**4. Complete Visit Checklist**

Display an outlet-type-specific checklist containing no more than five items.

**5. Record Business Discussions**

Capture:

- Discussion summary.
- Business challenges.
- Payment-related discussions.
- Order discussions.
- Agreed action items.
- Next follow-up date.

**6. Check-Out**

- Capture checkout timestamp.
- Calculate visit duration.
- Save checklist responses.
- Persist visit notes and action items.
- Mark the visit as completed.

**7. Visit History**

Allow BDMs to review previously recorded application visits separately from historical CSV records.

### E. Management Dashboard

Provides management with an overview of business and field operations, filterable live by territory/BDM and outlet type.

**Business Analytics**
- Six-month total billing, average monthly billing, and Feb→Jul comparison.
- Monthly billing combination chart with exact ₹ tooltips, units, active outlet counts, average billing per active outlet, and month-over-month % changes.
- Clickable, mutually exclusive outlet billing status categories (`All 6 Months`, `Active Recent`, `Dropped in Jul`, `Stopped Billing`, `No Billing Recorded`).
- Previously active stopped/dropped outlets clearly separated from outlets with no billing recorded.
- Sortable territory performance ranking and explicit retention formula (`active_outlets_jul ÷ active_outlets_feb`).

**Field Operations**
- BDM-wise outlet assignments.
- Historical CSV visit activity (kept strictly separate from app visits).
- Newly recorded application visits (total including drafts and completed).
- GPS evidence statistics (supporting evidence only).
- Pending follow-up actions.

**Business Insights**
- Dynamic rule-based insights generated directly from the filtered SQLite dataset.
- Billing stability vs. declining active outlet count analysis.
- Outlet reactivation opportunities and prior revenue at risk.
- Territory-level retention gap comparisons.

### F. Data Quality Review

Identifies potential inconsistencies in the original business datasets.

The module highlights:

- Duplicate-looking outlet records.
- Shared GPS coordinates.
- Uncertain BDM assignments.
- Multi-BDM assignment conflicts.
- Never-visited outlets.
- Historical visit anomalies.
- Billing and outlet-status inconsistencies.

Potential duplicates are flagged for human review rather than automatically merged or deleted.

### G. Configurable Checklist Templates

Supports four actual outlet types:

1. General Trade
2. Mobile Specialist
3. Premium Reseller
4. Multi-Yard

Each outlet type has an independently configurable checklist.

- Maximum five checklist items.
- Editable checklist templates.
- Frontend and backend validation.
- Checklist snapshots stored with individual visits.

### H. Follow-Up Action Management

Enables BDMs to track commitments made during outlet visits.

- Create action items.
- Associate actions with outlets and visits.
- Set follow-up dates.
- Track completion status.
- Review outstanding tasks.

---

## 3. Technology Stack

The application uses a lightweight full-stack architecture designed for straightforward local execution.

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Build Tool | Vite 8 |
| Styling | Tailwind CSS 4 |
| Routing | React Router DOM 7 |
| UI Animations | Framer Motion |
| Charts | Recharts 3 |
| Icons | Lucide React |
| Backend | Node.js, Express 4 |
| Language | TypeScript |
| API Validation | Zod 4 |
| Database | SQLite |
| Database Driver | better-sqlite3 |
| CSV Processing | csv-parse |
| Configuration | dotenv |
| Location Services | Browser Geolocation API |

### Design Principles

- Lightweight architecture.
- Clear separation of frontend and backend responsibilities.
- Reusable UI components.
- Validated API requests.
- Persistent local database.
- No mandatory paid external services.
- Responsive interface for field operations.

---

## 4. System Architecture

FieldPulse TN follows a single-project architecture in which the Express backend and Vite frontend are served together.

```text
                 FIELDPULSE TN
                       |
          +------------+------------+
          |                         |
     React Frontend             Express API
          |                         |
     React Router              REST Endpoints
          |                         |
     UI Components              Zod Validation
          |                         |
          +------------+------------+
                       |
                 SQLite Database
                       |
          +------------+------------+
          |            |            |
        BDMs         Outlets      Billing
          |            |            |
          +------------+------------+
                       |
              Historical Visits
                       |
             New Application Visits
                       |
             Analytics & Priorities
```

### Data Processing Workflow

```text
Original CSV Datasets
         |
         v
    CSV Parser
         |
         v
 Data Normalisation
         |
         v
 Data Validation
         |
         v
 Duplicate & Anomaly Detection
         |
         v
   SQLite Database
         |
         v
   Express REST APIs
         |
         v
    React Interface
         |
    +----+-----+
    |          |
   BDM      Management
Workspace   Dashboard
```

---

## 5. Database Design

SQLite is used as the primary database through `better-sqlite3`.

The database is automatically initialised when the application starts for the first time.

### Core Data Entities

| Entity | Purpose |
|---|---|
| BDM | Stores BDM information and territories |
| BDM Preferences | Stores configurable per-BDM daily visit targets |
| Outlet | Maintains all retail outlet records |
| Monthly Billing | Stores monthly outlet billing information |
| Historical Visits | Preserves original CSV visit records |
| Visits | Stores newly recorded application visits |
| Visit Checklist Responses | Stores checklist snapshots and responses |
| Visit Action Items | Stores business follow-up commitments |
| Checklist Templates | Maintains outlet-type-specific checklists |

### Data Integrity

The database implementation includes:

- Relational associations.
- Foreign key constraints.
- Unique outlet identifiers.
- SQLite WAL mode.
- Separation of historical and newly recorded visits.
- Validation of checklist limits.
- Preservation of original CSV information.

### Initial Data Import

On first startup, the application:

1. Creates the SQLite database.
2. Initialises the required tables.
3. Reads the four CSV datasets.
4. Normalises and imports records.
5. Preserves original raw columns.
6. Identifies potential duplicates and anomalies.
7. Seeds the four outlet-type checklist templates.

Database location:

`data/bdm_field_visits.sqlite`

---

## 6. Data Integrity & Engineering Decisions

Several important decisions were made to ensure the system does not misrepresent the original business data.

### 6.1 Duplicate Outlet Detection

All 820 outlet records are preserved independently using their original outlet codes.

The system identifies potential duplicate relationships using:

- Exact shared GPS coordinates.
- Matching base outlet names (normalised without `- Branch` suffix), owner names, and towns.
- Explicit `- Branch` naming patterns.

A total of 46 outlets are flagged for review.

These records are not automatically merged or deleted.

### 6.2 BDM Assignment Inference

The original `outlets.csv` does not contain a dedicated BDM Code column.

Therefore, the importer uses:

- Normalised town information.
- BDM territory information.
- Historical visit records.

Potential assignment conflicts and uncertain mappings are flagged for management review.

A total of 47 assignment-related records are flagged.

### 6.3 GPS as Supporting Evidence

The Browser Geolocation API captures location information during check-in.

Three GPS states are supported:

| Status | Meaning |
|---|---|
| GPS Captured | Browser returned coordinates |
| GPS Unavailable | Location could not be obtained |
| Permission Denied | User denied location access |

GPS coordinates are supporting evidence, not definitive proof of a specific outlet visit.

This distinction is particularly important because 40 outlets (20 pairs) share identical GPS coordinates.

### 6.4 Historical and New Visit Separation

Historical CSV records and new application visits are stored separately.

**Historical records:**
- Original visit information.
- Historical timestamps.
- Existing remarks.
- Data-quality anomaly flags.

**New application visits:**
- Check-in and checkout timestamps.
- GPS evidence.
- Checklist responses.
- Discussion notes.
- Follow-up actions.
- Computed visit duration.

This separation prevents newly recorded activities from altering the original historical dataset.

---

## 7. REST API Documentation

The backend exposes REST endpoints for outlet management, field visits, billing analytics and management operations.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Database health and outlet count |
| GET | `/api/bdms` | Retrieve all BDMs and preferences |
| PUT | `/api/bdms/:code/preferences` | Update configurable BDM daily visit target |
| GET | `/api/outlets` | Search, filter and paginate outlets (`pageSize` up to 1000) |
| GET | `/api/outlets/:code` | Retrieve complete outlet details |
| PATCH | `/api/outlets/:code/assignment` | Update reviewed BDM assignment |
| GET | `/api/checklists` | Retrieve checklist templates |
| PUT | `/api/checklists/:outletType` | Update outlet-type checklist (1–5 items) |
| POST | `/api/visits/checkin` | Create a new visit and snapshot checklist |
| GET | `/api/visits` | Retrieve newly recorded application visits |
| GET | `/api/visits/:id` | Retrieve single application visit details |
| PATCH | `/api/visits/:id` | Update in-progress visit information |
| POST | `/api/visits/:id/checkout` | Complete visit and calculate duration |
| DELETE | `/api/visits/:id` | Discard an in-progress visit |
| GET | `/api/historical-visits` | Retrieve historical CSV visit records |
| GET | `/api/action-items` | Retrieve follow-up tasks |
| POST | `/api/action-items` | Create an action item |
| PATCH | `/api/action-items/:id` | Update an action item |
| GET | `/api/management/summary` | Retrieve management analytics (optional `?bdm=` & `?type=`) |
| GET | `/api/data-quality` | Retrieve data-quality findings |

---

## 8. Project Structure

```text
FieldPulse-TN-BDM-Visit-Management/
│
├── docs/
│   └── screenshots/          # README application screenshots
│
├── data/
│   ├── csv/                  # Private source CSV datasets (not bundled publicly)
│   └── bdm_field_visits.sqlite
│
├── server/
│   ├── db.ts
│   ├── seed.ts
│   ├── analytics.ts
│   └── routes.ts
│
├── src/
│   ├── shared/
│   │   └── types.ts
│   │
│   ├── lib/
│   │   └── API client and utilities
│   │
│   ├── context/
│   │   └── BdmContext.tsx
│   │
│   ├── components/
│   │   ├── Layout.tsx
│   │   ├── management/
│   │   ├── motion/
│   │   └── ui/
│   │
│   ├── pages/
│   │   ├── BdmDashboardPage.tsx
│   │   ├── VisitWorkflowPage.tsx
│   │   ├── OutletsPage.tsx
│   │   ├── OutletDetailPage.tsx
│   │   ├── VisitsLogPage.tsx
│   │   ├── ActionItemsPage.tsx
│   │   ├── ManagementDashboardPage.tsx
│   │   ├── DataQualityPage.tsx
│   │   └── ChecklistTemplatesPage.tsx
│   │
│   ├── App.tsx
│   └── index.css
│
├── server.ts
├── package.json
├── bun.lock
├── README.md
├── AI-USAGE.md
└── .gitignore
```

---

## 9. Installation & Setup

### Prerequisites

Install the following:

- Node.js 20 or later.
- npm 10 or later.
- Git.

### Step 1: Clone the Repository

```bash
git clone https://github.com/Ruba2911/FieldPulse-TN-BDM-Visit-Management.git
```

### Step 2: Navigate to the Project

```bash
cd FieldPulse-TN-BDM-Visit-Management
```

### Step 3: Install Dependencies

```bash
npm install
```

### Step 4: Start the Application

```bash
npm run dev
```

### Step 5: Open the Application

Navigate to:

`http://localhost:3000`

The SQLite database and initial dataset import are handled automatically during first startup.

### Production Build

Generate the production build:

```bash
npm run build
```

Start the production application:

```bash
npm start
```

---

## 10. Application Modules

| Module | Primary User | Purpose |
|---|---|---|
| BDM Dashboard | BDM | Daily field activity and outlet priorities |
| Start Visit | BDM | Check-in and visit initiation |
| Outlets | BDM / Management | Outlet discovery and information |
| Visit Log | BDM / Management | Historical and new visit records |
| Action Items | BDM / Management | Follow-up management |
| Management Overview | Management | Business and field analytics |
| Data Quality Review | Management | Review inconsistent records |
| Checklist Templates | Management | Configure outlet-specific checklists |

---

## 11. Known Limitations & Assumptions

The application intentionally avoids generating business information that is not available in the supplied datasets.

| Limitation | Implementation Decision |
|---|---|
| No invoice-level outstanding balances | Payment discussions are recorded manually |
| No planned visit schedule | The system does not classify unplanned visits as missed visits |
| No product SKU or model information | Billing analytics use available monthly units and INR values |
| No billing history for 328 outlets | Classified as having no billing recorded during February–July 2026 |
| No explicit BDM Code in outlet master | BDM assignments are inferred and flagged for review |
| Shared outlet GPS coordinates | GPS is treated as supporting evidence only |
| No production authentication | Prototype BDM selection is used |

### Important Business Assumptions

- Non-billing does not automatically mean an outlet is permanently closed.
- Historical visits are not treated as verified visits.
- Potential duplicates require human review.
- Priority classifications are rule-based and explainable.
- Application visit statistics are maintained separately from historical CSV visit statistics.

---

## 12. Future Enhancements

Potential improvements for a production deployment include:

1. Secure authentication with role-based access control.
2. Persistent cloud database deployment.
3. Offline-first visit capture for low-connectivity areas.
4. Automatic synchronisation when internet connectivity returns.
5. Interactive territory maps.
6. Improved outlet-location verification using additional business evidence.
7. Advanced BDM performance and outlet-retention analytics.
8. Notifications for pending follow-up actions.
9. Exportable management reports.
10. Integration with inventory and payment systems.

---

## 13. AI-Assisted Development

AI tools were used throughout the development process to accelerate engineering activities.

The development process included AI assistance for:

- Dataset analysis and interpretation.
- Application architecture.
- Database schema design.
- Frontend and backend implementation.
- Business logic development.
- Debugging and documentation.

AI-generated suggestions and code were reviewed and validated during development.

Specific AI-related issues, corrections and verification activities are documented in:

**[AI-USAGE.md](./AI-USAGE.md)**

---

## 14. Live Deployment & Repository

- **GitHub Repository:** https://github.com/Ruba2911/FieldPulse-TN-BDM-Visit-Management
- **Frontend — Vercel:** https://field-pulse-tn-bdm-visit-management-roan.vercel.app  
  Hosts the production React 19 + Vite single-page application. Deep links and refreshes are handled via `vercel.json` SPA rewrites (with an `/api/:path*` proxy rewrite to the Render backend).
- **Backend API — Render:** https://fieldpulse-tn-bdm-visit-management.onrender.com  
  Runs the Express 4 + TypeScript server with auto-seeded SQLite storage and explicit CORS allowlisting (`CORS_ALLOWED_ORIGINS`). Verify status anytime via `/api/health`.

### Deployment Configuration Notes
- **Vercel Environment Variable:** `VITE_API_URL=https://fieldpulse-tn-bdm-visit-management.onrender.com` *(optional when using the `vercel.json` `/api/:path*` proxy rewrite).*
- **Render Environment Variables:** `NODE_ENV=production` and `CORS_ALLOWED_ORIGINS=https://field-pulse-tn-bdm-visit-management-roan.vercel.app`. Optional `DB_PATH` can point to a mounted persistent disk.
- **Free-Tier Behaviour:** Render's free tier spins down after inactivity (the first request may take ~30–60 seconds to wake up), and uses an ephemeral filesystem — newly recorded visits reset on redeploy unless a persistent disk or external database is configured.

---

## 15. Project Objective

FieldPulse TN demonstrates how an ambiguous real-world business problem can be translated into a functional software solution by combining:

- Business requirement analysis.
- Dataset investigation.
- Full-stack application development.
- Database engineering.
- Explainable business logic.
- Field workflow design.
- Data-quality management.
- AI-assisted development with human verification.

**The ultimate objective is to make field visits more meaningful for BDMs while giving management reliable visibility into business performance and outlet relationships.**

---

*FieldPulse TN — Turning Field Activity into Actionable Business Intelligence.*
