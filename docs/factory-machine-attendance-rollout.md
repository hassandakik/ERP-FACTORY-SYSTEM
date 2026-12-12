# Factory ZKTeco attendance rollout — phases 1–7

Factory only. ERP mode and other accounting modules must not be modified by this rollout.
The terminal retains facial templates; the system receives attendance event metadata only.

## Operator workflow
1. Register the disabled terminal and its location in Factory Settings > Attendance Devices; provision a credential and use the authenticated HTTPS integration or trusted private gateway.
2. Map each terminal PIN to an existing worker or employee. Do not reassign a historical PIN.
3. In Factory Settings > Machine Attendance, assign each dated shift with its location, timezone, start/end, grace, minimum break and half-day threshold. Assign rest days, leave and holidays explicitly.
4. Open Workers Attendance or Employees Attendance to review live scans, calculated hours and incomplete/unknown records. Export filtered rows or print the report.
5. After the shift capture window closes, check every unmapped scan and terminal upload. Explicitly approve attendance; absence requires a second confirmation. An approved day is recorded in the existing register without overwriting conflicting manual records.
6. Use the existing payroll flow. For selected Hourly/Daily workers only, the optional approved machine attendance calculation requires a current approval for every day of a 1–31 day period. Preview calculates base and separately configured overtime; generation rechecks evidence and worker rates under locks and retains the evidence fingerprint in payroll notes. Payment is still the existing separate workflow.

## Policy decisions for pilot acceptance
- Early arrivals are not automatically paid. Capture allows two hours before and three hours after a shift. Explicit IN/OUT and break/OT punches are required; ambiguous or missing punches require review.
- Night shifts belong to the shift-start date. Minimum break is deducted only to the extent not already recorded by paired scans.
- Machine mode is opt-in. Daily pay uses Present/Late/Leave = one unit, Half Day = half; rest/holiday = zero. Hourly pay uses approved regular minutes; hourly paid leave is refused pending a separate agreed policy. OT requires a positive configured rate. Fixed monthly/weekly salary rules stay unchanged.
- Existing employee payroll uses approved official attendance statuses; this rollout does not introduce employee hourly/OT monetary rates.
- A changed approval or conflicting official attendance cannot be used by machine payroll. Resolve through a reviewed correction process; do not overwrite evidence or posted payroll.
- A recent device heartbeat is not proof that every event has arrived: administrators must reconcile uploads before approval. Do not enable automatic absence deductions.

## Release gates
Keep this PR draft and production disabled. Phase 8 must run the focused protocol, mapping, schedule, approval, payroll and tenant tests, check the full CI suite, format/lint and language audit, and test duplicate and delayed uploads, company isolation, manual conflicts, overlaps, and stale payroll previews using disposable PostgreSQL. Validate recovery and correction workflows. No live salary or payment tests.
Phase 9 must confirm actual SpeedFace-V5L firmware protocol/authentication, punch codes, clock, offline replay and a pilot worker's attendance before enrolling the workforce.
