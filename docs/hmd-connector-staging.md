# HMD connector hosted read-only test service

A separate web service for trying the connector from Claude and ChatGPT. It uses made-up data and offers 35 look-up tools. It cannot create, change, delete, approve or export anything. It is not the live ERP, does not share an address, login, database or setting with it, and does not switch the connector on in production (`productionEnabled` stays `false`).

## What keeps it apart from the live ERP

- The service is its own program, `server/services/hmdConnector/staging/main.ts`. The live server never imports it.
- It uses the isolated connector host unchanged, so the same guards apply. The process must be a test process (`NODE_ENV=test`) and the database must be on the same machine with an `hmd_` test name. A live database address is refused at start.
- The database is created inside the container image, filled there with one invented company and listens only inside the container. The service refuses a database that holds any other company.
- The tools come from the `observe` rollout stage: one company and plain views only. That stage rejects any grant for a write, preview or export.
- `test-staff` is a view-only account. `test-admin` turns its access on or off and has no tools.
- Only registered AI clients can connect, each with one exact callback address: Claude, and ChatGPT when its address is set.

## Settings

See [connector-staging.env.example](operations/connector-staging.env.example). Use new passwords that are used nowhere else.

If the service refuses to start, its log names the reason:

| Code | Fix |
| --- | --- |
| `staging_issuer` | Give the bare https address, without a path or trailing slash |
| `staging_staff_password`, `staging_admin_password` | Use 16 to 72 characters |
| `staging_same_password` | Give the two accounts different passwords |
| `staging_chatgpt_callback` | Copy the callback exactly as ChatGPT shows it |
| `staging_port` | Use a port from 1 to 65535 |
| `staging_sample_company`, `staging_foreign_company` | Use the database built into the image, not another one |

## Create the service

`deploy/connector-staging/render.yaml` describes it for Render. Creating it starts a paid service, so it needs the owner's approval first. Automatic deploys are off.

The database lives in the container. A new deploy or a restart on a new machine puts back the original sample data, signs everyone out and disconnects the AI. Turn access on and connect again after that.

To run it on a computer with Docker:

```sh
docker build -f deploy/connector-staging/Dockerfile -t hmd-connector-test .
docker run --rm -p 10000:10000 --env-file my-test-settings.env hmd-connector-test
```

Sign-in needs https, so put an https proxy or tunnel in front of it.

## Connect an AI

1. Open the service address, sign in as `test-admin` and choose **Turn access on**. Sign out.
2. In Claude, add a custom connector with the address `https://<service>/mcp`. Choose your own OAuth client, enter the client ID `claude` and leave the secret empty.
3. In ChatGPT, create a connection to the same address with a predefined OAuth client, client ID `chatgpt` and no secret. Copy the callback address ChatGPT shows into `HMD_STAGING_CHATGPT_CALLBACK_URL` and deploy again, then do step 1 again.
4. When the browser opens this service, sign in as `test-staff` and choose **Authorize**.
5. Tell the AI the company number shown on the service page (1). Every tool asks for it.

Then follow `docs/PRIVATE_CLIENT_ACCEPTANCE.md` in the connector repository. `node scripts/private-client-check.mjs https://<service>/mcp` there checks the public sign-in details without an account.

## Stop it

- **Turn access off** disconnects the test staff account at once.
- **Stop the connector** refuses every AI request until the service restarts.
- Suspend or delete the service at the host to remove it. No live data or setting is affected.

## Browser consent

The connector writes its consent page with `Referrer-Policy: no-referrer` and `form-action 'self'`. A real browser then submits the page with `Origin: null`, which the connector refuses, and would block the return to the AI client. `stagingHttp.ts` relaxes those two headers for that page only. The exact origin, session and one-time CSRF checks still apply. The connector package should adopt this before any production rollout.

## Not covered

Writes, approvals, exports, factory, retail and properties pages, and real data stay out of this service. Passing this test does not authorize production use. See `docs/PHASE15_ROLLOUT.md` in the connector repository.
