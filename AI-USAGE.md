# AI Usage Log

This file honestly records how AI assistance was used during the development of **FieldPulse TN**, including real issues encountered and corrected during verification.

## How AI Was Used
- **Dataset analysis**: Wrote Python scripts to inspect row counts, missing values, formatting inconsistencies, shared GPS coordinates, status-vs-billing mismatches, and visit-log anomalies across all four CSV files.
- **Architecture & schema design**: Structured a single-root Express + Vite + TypeScript + SQLite (`better-sqlite3`) project with separate tables for historical CSV records and new field visits.
- **Implementation**: Built the automated CSV importer, Zod-validated Express API routes, rule-based outlet prioritisation engine, BDM field visit workflow (with Browser Geolocation supporting evidence and configurable ≤5-item checklists), management analytics dashboard, and data-quality review UI.
- **Verification**: Ran TypeScript linting (`tsc --noEmit`), Vite production build, and live SQLite smoke tests to verify imported counts and business logic.

## Real Issues Caught & Fixed During Development
1. **Truncated Python analysis output during Step 1**: The initial dataset inspection script printed too many rows at once, cutting off the first 1,407 bytes (missing-value counts for `bdms.csv` and `outlets.csv`, plus the single never-visited outlet code). Fixed by running a compact follow-up script that printed exact untruncated counts, identifying `OA0807` (*Muthu Digital - Branch*, Coimbatore) as the only never-visited outlet.
2. **Overly broad duplicate-outlet rule during SQLite smoke test**: The first version of `server/seed.ts` flagged any two outlets sharing `(Owner Name, Town)`, which produced **245** possible duplicates because common Indian names repeat across unrelated shops in the synthetic dataset. Caught immediately during the database smoke test and tightened to flag only exact shared GPS pairs, `- Branch` suffix records, or matching `(base outlet name, owner name, town)`. Re-verified that the queue dropped from **245** noisy records to **46** high-signal records while still catching 100% of the `OA0798`–`OA0820` tail entries.

## Deliberate Human / Design Guardrails Maintained
- Never invented missing columns (no fabricated overdue payment dues, SKU names, or planned-visit schedules).
- Never merged or deleted duplicate-looking outlets; all 820 outlet codes remain preserved separately.
- Never treated GPS capture as absolute verification of a visit, especially because 40 outlets share exact GPS coordinate pairs.
- Kept historical CSV visit logs strictly separate from newly recorded field visits.
