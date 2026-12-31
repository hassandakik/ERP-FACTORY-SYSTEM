# AI connector on the live ERP (read-only)

People an administrator has named can ask Claude or ChatGPT about the real ERP. The connector only looks things up. It cannot create, change, delete, approve or export anything.

## Owner decisions (2026-12-30)

| Question | Decision |
| --- | --- |
| Which companies | All of them. Each person reaches the companies they already work in. This skips the one-company first stage of the connector's rollout runbook. |
| Who | The owner and named staff. Each signs in as themselves. |
| An administrator's own access | A second active administrator must turn it on. |
| State after release | Switched on. Nobody can connect until an administrator names them. |

Nothing beyond look-ups is approved. Writes, approvals, exports and scheduled work need a new decision.

## What a person can see

- Every request reads the person's account, company role, page permissions and ticked ERP pages again. A right taken away there is gone from the connector on the next request.
- A role in another company, given later, opens that company to the assistant too. Its administrator is not asked again.
- People limited to one location, and people with hidden cost fields, get no data. The connector cannot yet hide those parts for them.
- `hmd_companies` lists the companies the assistant may ask about. Every other tool needs one company number and answers for that company only.
- PostgreSQL runs each page query read-only, under the ERP's company row security. The connector writes only its own three tables.
- What a person asks to see is sent to the AI service they use.

## Name a person

1. Open Settings, **AI assistant**.
2. Turn on **May connect** next to the person. The ERP asks for your password.
3. The person adds the address and client ID shown there to their assistant, signs in to the ERP and presses Authorize.

You must be an administrator of every company the person works in. Turning access off ends their connections. A look-up already running can delay this by a few seconds.

## Stop it

Use the first one that is available:

1. Settings, AI assistant: turn off **AI connection for all companies**. Any administrator can do this, without a password. Every server refuses the next request. Only an administrator of every company, or a Developer, can switch it on again.
2. Set `HMD_CONNECTOR_DISABLED=1` in the hosting settings and restart. The connector then answers every request with an error.
3. Turn off access for one person.

An assistant keeps what it was already told.

## Roll back

Switch the connector off, then revert the release that added it. Keep the three `hmd_connector_*` tables: they hold the audit log, and no older version reads them. The connector changes no business data, so there is nothing to reverse in stock or accounts.

## Settings

All are optional on Render.

| Name | Use |
| --- | --- |
| `HMD_CONNECTOR_PUBLIC_URL` | Public https address without a path. Without it, `RENDER_EXTERNAL_URL` is used. With neither, the connector does not start. |
| `HMD_CONNECTOR_CHATGPT_CALLBACK_URL` | The callback ChatGPT shows when the connection is created. Without it only Claude can connect. |
| `HMD_CONNECTOR_DISABLED` | `1` is the emergency stop. |

If the connector cannot start, the ERP runs without it and logs "Could not start" with one of these codes:

| Code | Meaning |
| --- | --- |
| `live_public_address` | `HMD_CONNECTOR_PUBLIC_URL` is not a public https address without a path. |
| `live_chatgpt_callback` | `HMD_CONNECTOR_CHATGPT_CALLBACK_URL` is not a ChatGPT address. |
| `live_page_…` | The list of pages and its rules disagree. This is a fault in the release. |

Changing the address disconnects everyone. They connect again with the new one.

## Limits

- 3 database connections for look-ups, and 7 seconds for each query.
- A minute allows 120 requests for each person, 1200 for each address and 60 refused ones for each address.
- An access token lasts 10 minutes and is renewed for up to 30 days. Then the person signs in again.
- A release that changes the list of pages asks everyone for permission again.

## Audit log

`hmd_connector_security_audit` records sign-ins, refusals, look-ups, named people and the switch. Made-up credentials, and requests while the connector is off, are not recorded. The database refuses to change or delete its rows. It holds no tokens, passwords or results.

## Approval record

| Item | Value |
| --- | --- |
| Connector package | `hmd-system-connector` 0.41.0; its digest is in `package-lock.json` |
| Connector commit | `connectorCommit` in `.github/hmd-connector-compatibility.json` |
| ERP commit | The merge commit of the pull request that added this page |
| Tools | `hmd_companies` and the ERP and business page views in `server/services/hmdConnector/live/liveRegistry.ts` |
| Approver, switch owner and rollback owner | The repository owner |
| Backup | The database's normal backup. The tables were added in an earlier, separate release |

## Tests

`tests/hmd-connector-live.database.test.ts` signs in, connects and reads over HTTP with made-up data, as a database login that row security applies to.
