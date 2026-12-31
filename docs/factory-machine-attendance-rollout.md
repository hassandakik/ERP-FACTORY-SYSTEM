# Factory ZKTeco attendance rollout — phases 1–7

Factory only. ERP mode and other accounting modules must not be modified by this rollout.
The terminal retains facial templates; the system receives attendance event metadata only.

## Operator workflow
1. Register the disabled terminal and its location in Factory Settings > Attendance Devices; provision a credential and use the authenticated HTTPS integration or trusted private gateway.
2. Map each terminal PIN to an existing worker or employee. Do not reassign a historical PIN.
3. In Factory Settings > Attendance Devices > Machine Attendance, assign each dated shift with its location, timezone, start/end, grace, minimum break and half-day threshold. Assign rest days, leave and holidays explicitly.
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

## Phase 9 physical-only acceptance and rollback

Do this only on Hassan's machine with the real SpeedFace-V5L, a disposable Factory sandbox company/location and synthetic pilot identities. Keep the PR draft and production disabled. Do not collect production worker biometrics, copy face images/templates into ERP, use production attendance/payroll records, or post/pay production payroll.

### Preflight

1. Record the terminal model, serial and exact firmware/build shown on the device. Photograph or transcribe the current network, clock/timezone and attendance punch-code settings without exposing credentials.
2. Confirm TA Push/ADMS is already configured. Verify from the actual firmware/manual and a redacted capture whether this firmware can send the required HTTPS Authorization header. If it cannot, use the existing authenticated relay design on an always-on Factory LAN host—not Hassan's laptop—and keep the relay-to-ERP path behind the protected private HTTPS gateway. Do not expose the ERP endpoint directly or weaken gateway authentication, TLS, IP restrictions, rate limits or audit logging.
3. Export and verify a restorable terminal backup before changing any device mode or attendance configuration. If the vendor says a mode change is required, stop until the backup has been confirmed and the vendor-specific restore steps are available. Do not change mode merely to make the test pass.
4. Register the terminal disabled in the sandbox Factory company/location, using its real timezone and firmware. Provision a new sandbox-only gateway credential; never reuse or print a production secret.
5. Create synthetic worker and employee records and map only their test PINs. Confirm the ERP stores event metadata only—no facial image, template or other biometric payload.

### Live sandbox acceptance

1. Enable the sandbox device and verify authenticated options/heartbeat traffic. Confirm wrong credential, non-TLS, unknown serial, disabled device and biometric-payload requests remain rejected.
2. With the vendor's documented punch-state and verify-mode codes visible, use a non-payroll synthetic identity to select physical IN and OUT on the terminal and perform the punches. Record the device wall clock and ERP receipt time. Confirm the terminal's emitted codes match the documented selections, the registered timezone produces the expected UTC instant/work date, and the calculated minutes match the physical IN/OUT interval (including a night-shift case); do not infer undocumented codes.
3. Test both offline boundaries separately. First disconnect terminal-to-relay, create one synthetic punch, reconnect and confirm exact-once upload with its original device time. Then leave the relay running but make ERP unreachable, create a different punch, restore ERP access and confirm exact-once upload with that second original device time. Replay each captured upload once more through the simulator/relay and confirm retries deduplicate, distinct punches remain distinct, and acknowledgements occur only after durable commit.
4. Send a mixed/partial fixture containing valid records plus one malformed record. Confirm the batch is rejected without partial persistence, then resend the corrected batch and confirm it is accepted exactly once. Test an unmapped PIN and verify it is retained for review without changing attendance.
5. Reconcile device counters/export against ERP events before approval. Schedule a dated shift, review missing/ambiguous punches, approve the complete synthetic day, and verify a delayed post-approval punch marks evidence changed and blocks payroll until re-review.
6. Preview and generate sandbox payroll only for selected Daily and Hourly synthetic workers with current approvals. Confirm stale previews, conflicts, missing days, paid hourly leave without policy and missing OT rates are blocked. Confirm Monthly/Weekly/salaried calculations and existing manual attendance remain unchanged. Do not mark payment complete.
7. Exercise Factory Settings > Attendance Devices, Factory Settings > Attendance Devices > Machine Attendance, Workers Attendance and Employees Attendance in the actual browser used on Hassan's machine. Save redacted screenshots and the terminal/gateway audit IDs; never include credentials or biometric material.

### Pass, rollback and evidence

- Pass only when terminal firmware/protocol codes are identified, all sandbox cases above reconcile, no cross-company data is visible, and no salaried/manual/production record changed.
- On any mismatch, disable the ERP device record first, revoke its sandbox credential, stop the private-gateway route, and preserve redacted device/gateway/ERP logs for diagnosis. Do not delete scan evidence or overwrite attendance.
- If a device setting changed, restore the verified backup and original network/TA Push/timezone/punch-code configuration using the vendor procedure, then confirm normal standalone terminal operation.
- Remove synthetic mappings and sandbox access only after exporting the redacted acceptance evidence. Leave production enrollment, workforce biometrics, deployment, merge and payroll authorization as separate approved actions.
