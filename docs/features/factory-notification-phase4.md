# Factory notification events (Phase 4)

Phase 4 extends the tenant-scoped notification inbox and Web Push transport with opt-in Factory lifecycle events. It does not modify Factory valuation, warehouse quantities, trip accounting, attendance records or permissions.

| Event | Commit boundary | Source |
|---|---|---|
| `FACTORY_CONTAINER_OFFLOADED` | New raw-stock receipt and audit committed, including continuation receipts; replays excluded | `server/routes/factory/raw-stock/rawStockOffloadRoutes.ts` |
| `FACTORY_PAYROLL_GENERATED` | New payroll batch generated and audited (replays excluded) | `server/routes/payroll/centralFactoryPayrollGenerationRoute.ts` |
| `FACTORY_BALES_FINALIZED` | At least one pressing bale is finalized and Daybook entry saved | `server/routes/factory/bales/balesFinalizeRoutes.ts` |
| `FACTORY_MIX_BATCH_CREATED` | Mix batch creation and Daybook entry saved | `server/routes/factory/mix-batches/create.ts` |
| `FACTORY_MIX_BATCH_COMPLETED` | Mix batch marked completed, audit committed | `server/routes/factory/mix-batches/finalize-delete.ts` |
| `FACTORY_DISPATCH_TRIP_CREATED` | New truck dispatch and history written | `server/routes/factory/customer-orders/loading-dispatch/loadingDispatchRoutes.ts` |
| `FACTORY_DISPATCH_TRIP_CLOSED` | Scans compared, signed trip closure committed | `server/routes/factory/customer-orders/registerFactoryLoadingDispatchLifecycleRoutesStep2.ts` |
| `FACTORY_DISPATCH_TRIP_REOPENED` | Supervisor-authorized trip reopening committed | `server/routes/factory/customer-orders/loading-dispatch-lifecycle/loadingDispatchLifecycleRoutes.ts` |
| `FACTORY_DISPATCH_TRIP_POSTED` | New, non-replayed trip financial posting committed | `server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes.ts` |
| `FACTORY_DISPATCH_TRIP_REVERSED` | Trip financial reversal committed | `server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes.ts` |
| `FACTORY_ATTENDANCE_UPDATED` | Attendance batch write and audit committed | `server/routes/registerFactoryAttendanceRoutesPart1.ts` |

Each event is off by default until an Admin/Developer configures eligible recipients for that company in Notification Settings. Factory bell-tab filtering includes the event types prefixed `FACTORY_`. Notifications are delivered only to active users who still belong to the source company. Web Push payloads contain minimal titles; full inbox content is available only through authorized APIs.

Create/finalize/close/post/reverse/reopen events use entity and revision identity for retry deduplication. Container offloads use the persisted receipt ID, keeping later partial receipts distinct while excluding receipt replays. Attendance updates and bale finalizations use the inbox service's short-window duplicate suppression so a subsequent meaningful change remains eligible for an alert. Duplicate trip-posting replays emit no new event.

Notifications are scheduled **after** committed business actions; notification failures cannot alter those transactions or their HTTP responses. No default recipients are installed. Other pre-existing Factory loading and invoice notification events continue working as before.

## Verification

`tests/factory-notification.test.ts` covers event registry/settings, company guards, revision identity, post-commit emission and nonblocking behavior. Before declaring Phase 4 complete, check the backend/frontend test suite, source formatting, TypeScript, lint, audit and access gates, Security, E2E, Native Builds and Phase Contracts. Browser-level push delivery still requires VAPID configuration and controlled physical-device testing after deployment to a nonproduction environment.

No production deployment, branch merge or accounting behavior modification is included in this phase.
