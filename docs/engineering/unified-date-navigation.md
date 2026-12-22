# Unified date navigation

Phase 1 implements the shared UI foundation. It does not migrate existing pages or change any API, stored transaction date, tenant scope, permission, posting lock, or accounting calculation. The feature branch is intentionally kept separate from main until the later phases are reviewed together.

## Migration contract

- Wrap the existing picker with `PeriodDateNavigation` for a report range, or use `DateNavigation` for single dates or other controlled controls. Both render the same previous/next buttons used by the Daybook design.
- Supply `scopeKey` using the workspace, selected company, and active route/tab identity; changing it invalidates a pending F2 dialog. Set `active` only on the visible eligible query filter. Where multiple visible filters exist, mark at most one primary. Focus inside a specific control takes precedence. Ambiguous registrations fail closed.
- Select the unit explicitly: day for a custom range and Daybook, week for weekly reports, month for monthly reports, year for yearly reports. Keep the unit after navigation changes the filter preset to custom. Calendar-aligned month/year ranges preserve their end boundary. Other month/year dates clamp to the destination month. Day/week moves preserve the exact day span.
- Pass existing date restrictions as ISO dates in `bounds`. An invalid or out-of-range result does not partially update the filter. All Time cannot step; F2 can start a one-day range if permitted. F2 anchors a bounded range to the selected date while preserving the day span; one-sided ranges retain the empty boundary.
- Remove the page's old keyboard and legacy date-jump subscriptions in the same migration. Never mount a scoped filter on a transaction date editor. Use `data-date-navigation-ignore` for custom key-owning surfaces (photo zoom, scanner controls, editable grids).
- Use the page's existing state setter and query/export paths. Do not dispatch writes from a date navigation callback. Company-local today and allowed dates remain supplied by the caller.

## Phase 1 checks

Co-located Vitest tests cover date arithmetic, invalid/empty ranges, bounds, keyboard and numpad keys, editable targets, dialogs, unsaved edits, focused/primary/hidden controls, cleanup, visible buttons, scoped F2, scope changes, and unmigrated legacy F2. The full route-by-route rollout and live browser acceptance are later phases.

Connector compatibility: UI-only report filter controls are excluded from connector operations. No route, access rule, permission, service contract, or tool activation is changed. The pinned compatibility audit is unchanged.

