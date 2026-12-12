# Factory ZKTeco attendance — Phase 1

Scope: Factory Mode only (company types factory and factory_v2). No ERP mode routes, attendance status changes, payroll calculation changes, or deployment. Target device: SpeedFace-V5L with TA Push/ADMS.

Migration 0080 adds three FORCE-RLS tables:
- factory_attendance_devices: globally unique serial, factory company and its location, timezone, model/firmware, disabled by default, credential hash and heartbeat/sync timestamps.
- factory_attendance_device_people: a device PIN links to exactly one existing worker or Employee in the same company. Preserve leading zeros. A PIN must never be reused for another person; Phase 4 must enforce immutable binding and retire (not delete) mappings. Unmapped scans are retained.
- factory_attendance_scan_events: original wall-clock time, timezone snapshot, optional normalized UTC time, receipt time and punch/verification/work codes. Exact retransmissions are deduplicated by the unique tuple. Keep distinct events; do not infer attendance from scan order alone. Store no raw payloads, templates or facial images. Serialize bigint IDs as strings at API boundaries.

Phase 2 requirements:
- Authenticate device or approved local gateway using a real provisioned credential; a serial number alone is not authentication. Require TLS; if native device auth cannot be secured, use a restricted authenticated gateway. Never trust an incoming company ID. A narrow audited lookup may resolve device identity before entering a verified company scope; FORCE RLS is active on new tables.
- Device and location scope must match. Use the registered timezone; validate it as an IANA timezone. Preserve original wall time and flag ambiguous/nonexistent DST times for review instead of inventing UTC.
- Normalize protocol codes and reject oversized fields and biometric payloads before persistence. Acknowledge records only after durable commit; use the event unique key for idempotent retries. Do not automatically mark attendance, absence, or payroll in the ingestion step.
- Do not move a device to another company or location with pending uploads; create a new controlled enrollment if needed. Keep historical scans and employee mapping intact.
- Add access control and retention/employee notice before production enrollment. No physical device or endpoint is enabled in this phase.

Verification: run the numbered migrations against disposable PostgreSQL 18, regenerate/check the catalog manifest using the repository migration tool, run the factory-attendance schema test and typecheck. Do not apply to production from this branch. If main adds a migration numbered 0080 before merge, renumber this unapplied migration to the next available number and regenerate the manifest.
