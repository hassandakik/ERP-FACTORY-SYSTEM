# Write routes without a declared rule

`config/route-access-manifest.json` records the guards of every route. A write
route whose entry has `"roles": "any"`, `"permission": "none"` and no single
`policy` shows no rule beyond sign-in. This page says why each of those routes
is right as it is, where its real check lives, and which ones were gaps.

Reviewed 2026-12-25, handler by handler: 173 entries before, 148 after.
View Only and Create Only accounts are refused on writes before any of these
handlers run (`blockViewOnlyWrites`, `blockUnverifiedCreateOnlyWrites`).

| Class                                | Entries |
| ------------------------------------ | ------: |
| Real gap, fixed                      |       7 |
| Handler check moved to a route guard |      21 |
| Always answers 403 (retired cutover) |      34 |
| Public or token sign-in by design    |      12 |
| Self-service: the caller's own data  |      38 |
| Checked inside the handler, kept     |      62 |
| Open to every signed-in role, kept   |       2 |

The three Supplier Partner gaps are closed inside the module guard, so they
stay in the 148 and are also counted under "Checked inside the handler".

## Gaps that were fixed

| Route                                      | Who could use it before                            | Now                                                           |
| ------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------- |
| `POST /api/files/upload`                   | a POS user could add files to Settings > Files     | `requireNonPOS`, like the folder routes                       |
| `PATCH /api/files/:id`, `DELETE`           | a POS user could rename, move or delete any file   | `requireNonPOS`; offline replay refuses POS too               |
| `POST /api/supplier-profit-check/analyze`  | a POS user could read supplier cost comparisons    | `requireNonPOS`, like the save routes of the page             |
| `POST /api/sp/prepaid`                     | POS holds `sp_view` and could post a money voucher | `sp_container_manage`                                         |
| `POST /api/sp/aliases`, `DELETE .../:id`   | `sp_view` was enough to change item aliases        | `sp_container_manage`                                         |

In `server/routes/sp/spAccessControl.ts` the fallback of `classifyPermission`
is `sp_view` for reads only. A new Supplier Partner write that nobody
classified therefore needs `sp_container_manage`, not read access.

## Moved from the handler to a guard

Same roles, same 403 status. The body is now the standard `ROLE_FORBIDDEN`.

- Admin, Owner, Developer: `/api/container-tracking/*` (6),
  `/api/whatsapp/message-schedules` (3), `POST /api/business-alerts/run-checks`.
- Admin, Developer: `/api/approvals/:id/{approve,reject,execute}`,
  `POST /api/business-alerts/:id/reopen`, `PUT /api/notification-rules`.
- Developer: `/api/screen-feed/admin/runtime*` (4), `/api/screen-feed/admin/rollout*` (2).

## Always 403

`/api/sp/migration/cutover` is one `app.all` guard that refuses every method.
Express lists it once per HTTP method.

## Public or token sign-in

| Route                                                      | What proves the caller                         |
| ---------------------------------------------------------- | ---------------------------------------------- |
| `POST /api/stock-transfer-order/wa-approval/webhook`       | bearer secret of the approval service          |
| `POST /iclock/cdata`, `/iclock/cdata.aspx`                 | attendance device credential, HTTPS only       |
| `POST /shared-stock/data`                                  | signed catalogue key, phone code for an order  |
| `HEAD /api/whatsapp/fast-file/:token`                      | single-file token                              |
| `POST /api/auth/login`, `logout`, `2fa/enroll/*`, `2fa/verify`, `passkey/authenticate/*` | the sign-in itself |

## Self-service

Every handler uses the user id of the session, never one from the request.

- Password, two-step verification, passkeys, sessions: `/api/me/password`,
  `/api/user/change-password`, `/api/auth/confirm-password`,
  `/api/auth/2fa/setup/*`, `recovery-codes`, `DELETE /api/auth/2fa`,
  `/api/auth/passkey/register/*`, `DELETE /api/auth/passkey/:id` (fresh password
  proof), `DELETE /api/sessions` and `/:sid` (ending another user's session also
  needs the company-user-administration policy).
- Preferences and presence: `user-preferences`, `language-preference`,
  `user/notes`, `user-presence` (3), `client-metrics/web-vitals`,
  `seasonal/christmas-mode/preference`, `auth/set-company` (membership checked).
- Messages: `/api/chat/*` (5), `/api/notifications/*` (6).
- Own screen session: `/api/screen-feed`, `pointer`, `tab-heartbeat`, command
  and keyboard-command results.
- `POST /api/generate-barcode` (draws an image, stores nothing).

## Checked inside the handler

These checks read current membership from the database, depend on the request
or answer with their own error code, so they stay where they are.

| Routes                                        | Check                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `POST /api/exchange-rates`                    | `rateSaveAccess` (`server/routes/auth/exchangeRateSaveSteps.ts`): others may save today only |
| `/api/offline/browser-sync/*`                 | `assertBrowserPostingAccess`, then the rule of the replayed operation                       |
| `/api/offline/pc-sync/*`                      | `authorize` of each apply handler in `server/edge`; flags: Admin or Developer               |
| `/api/offline/legacy-queue/decisions`         | records the decision of the queue's own user                                                |
| `/api/intercompany-container-trading/*`       | `requireMembership`, `withTradeScope`, `requirePairedCashAuthorization`, Owner or Developer for shared charges |
| `/api/intercompany-requests/:id/*`            | recipient of the link and member of the destination company                                 |
| `/api/cost-centers/*`                         | `cost-center-page-access` policy and the edit role sets of the module                       |
| `/api/permissions-v2/*`                       | `requirePolicyAdmin`                                                                        |
| `POST /api/system/parent-company`             | `global-maintenance` policy                                                                 |
| `/api/settings/pos-transfer-approval`, `/api/pos-transfer-approval/*` | privileged role; the configured POS delegate                        |
| `/api/screen-feed/control/sessions/:id/stop`  | target user, controller or a controlling role                                               |
| `/api/chatbot/*`                              | `requireAIActionPermission` (`server/lib/aiActionPermission.ts`)                             |
| `POST /api/approvals`, `DELETE /api/approvals/:id` | anyone may ask; only the requester may withdraw                                        |
| `/api/sp/*`                                   | `enforceSpAccess` with `classifyPermission` (`server/routes/sp/spAccessControl.ts`)          |

## Open to every signed-in role

- `POST /api/lookup/reference/:ref/scan`: records who scanned a label on the shop floor.
- `POST /api/ai-validation/run`: compares stored figures and changes nothing.

## Open questions for the owner

- `GET /api/files` and the read routes of the supplier profit check are still
  open to POS users.
- Clearing a chat removes the messages for both people.
- A user holding only the `sp_reports` grant can finalise a legacy profit split.

## Keeping this current

`tests/write-route-role-guards.test.ts` holds the refused and the allowed role
of every fixed gap. Give a new write route a declared guard; add a line here only
when its check has to live in the handler.
