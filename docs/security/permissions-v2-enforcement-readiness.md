# Permissions V2 — enforcement switch readiness review

**Decision owner:** the business owner. This review does not change any
environment. `PERMISSIONS_V2_ENFORCEMENT` stays unset until the owner sets it.

Reviewed on 2026-12-23 against `main`. Sources:
`server/middleware/permissionsV2Enforcement.ts`,
`server/services/security/permissionsV2Activation.ts`,
`server/services/security/effectivePermissionStore.ts`,
`shared/effectivePermissions.ts` and the release gate record
`server/services/security/permissions-v2-release-readiness.json`.

## What the switch does

There are two independent switches. Neither can widen access: V2 is
restrict-only. It can refuse a write the legacy rules allow, never allow one
they refuse.

| Switch | Effect when `enabled` | Effect when unset |
|---|---|---|
| `PERMISSIONS_V2_COMPANY_ACTIVATION` | An administrator may move a company's V2 policy from shadow to active (`PUT /api/permissions-v2/activation`). Moving back to shadow or rolled_back is always allowed. | No company can be activated. |
| `PERMISSIONS_V2_ENFORCEMENT` | For an **active** company, a business write whose route has a reviewed business-action mapping (`shared/access-control-v2-route-review.json`) is checked against the person's effective permissions and refused with 403 `PERMISSION_V2_DENIED` when not allowed. | The middleware returns immediately and does no database work. |

With enforcement enabled, every mapped write by a non-admin user reads the
company's role, legacy module access and V2 snapshot: two to four extra
queries per write. Reads (`GET`, `HEAD`, `OPTIONS`), signed-out requests and
Admin/Owner/Developer requests are not checked.

**Enforcement alone changes no decision** while every company is in shadow
mode, because `matrix.enforced` is only true for an active company. It does add
the extra reads above. If they fail for any reason other than missing V2
tables, the write is refused with 503 `PERMISSION_SERVICE_UNAVAILABLE`
(fail-closed). Missing tables read as shadow and are not refused.

## Gate status

From `permissions-v2-release-readiness.json` (`rolloutMode: shadow`,
`releaseAuthorized: false`):

| Gate | Status | What is missing |
|---|---|---|
| handler-review | verified | — |
| frontend-role-parity | blocked | Walkthrough as View Only and Create Only on a deployed staging build (desktop and mobile, light and dark, English/Arabic/French) |
| migration-staging | blocked | A staging database, a verified backup location, the production service role and written approval for the run |
| data-integrity | blocked | The staging before/after comparison (needs the staging run) |
| cross-company-rbac | blocked | The location-scoped (POS location and cashbox) and resource-lifecycle matrix on staging data |
| rollback-drill | blocked | The drill recorded on staging by an administrator |
| quality-ci | blocked | Required CI green on the release commit chosen for production |
| training-monitoring | blocked | A named support owner and escalation path; an alert destination (`LOG_ALERTS_ENABLED`, `LOG_ALERT_WEBHOOK_URL`) with a test alert received; administrators reviewed the guide |
| owner-signoff | blocked | Owner approval for staging migration and each activation step |

## Recommendation

Enabling `PERMISSIONS_V2_ENFORCEMENT` on its own is **low risk**: no company
is active, so no decision changes. The cost is the extra reads on mapped
writes, plus a 503 for a write when they fail. It is still only useful once a
company is activated, and activation is blocked by the gates above.

Recommended order:

1. Configure the alert destination and confirm a test alert arrives
   (training-monitoring).
2. Run the staging certification in
   [permissions-v2-staging-certification.md](permissions-v2-staging-certification.md),
   including the rollback drill (migration-staging, data-integrity,
   rollback-drill).
3. On staging, set both switches and repeat the cross-company and role
   walkthroughs (cross-company-rbac, frontend-role-parity).
4. Owner sign-off; record each gate's evidence in the readiness file.
5. In production, set `PERMISSIONS_V2_ENFORCEMENT=enabled` first, watch the
   `permission_service_error` signal for a day, then set
   `PERMISSIONS_V2_COMPANY_ACTIVATION=enabled` and activate one test company.

## Checks before setting the switch in production

- [ ] The `access_*` migrations (`20261024_001`, `20261107_001`) are applied.
- [ ] No company is in `active` mode unless that is intended:
      `SELECT company_id, mode FROM access_policy_versions WHERE mode = 'active';`
- [ ] The alert destination is configured and tested.
- [ ] Someone is watching the logs for `PERMISSION_V2_DENIED` and
      `PERMISSION_SERVICE_UNAVAILABLE` for the first day.

## Rollback

- Per company, with no deploy: set the company's mode to `rolled_back` or
  `shadow` from Users & Permissions or `PUT /api/permissions-v2/activation`.
- Everywhere: unset `PERMISSIONS_V2_ENFORCEMENT` and restart. The middleware
  then does no work at all.
