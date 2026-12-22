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


## Phase 2 — existing date shortcuts

Migrated ERP and Properties Daybook (shared page), Factory Daybook, POS Daybook, Sales Report, Transaction Journal, Factory Waste, Bales History and Production Overview. All these views now use the same scoped keyboard registration and previous/next controls. Existing Daybook and Production button IDs and Bales History toolbar IDs remain stable. The Bales History overview date stays linked to the toolbar's single controlled date; the toolbar owns the navigation buttons.

Daily views preserve their prior one-day stepping of both range endpoints. F2 selects one calendar day, which preserves existing Daybook and Sales Report behavior and makes the remaining migrated views consistent. All Time remains unbounded on a step (F2 can select a day). Production Overview only registers its dates while its Production tab is active. The original query parameters, date state setters, search, company filters, exports and mutations are unchanged; all navigation occurs in read filters.

Removed the six previous keyboard implementations and redundant date stepping functions. The global legacy F2 dialog remains available for unmigrated report pages in phases 3 and 4. The feature adds no connector operation, permission or data mutation. Full repository CI and live testing remain for the final rollout.

