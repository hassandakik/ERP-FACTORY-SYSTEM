#!/usr/bin/env node
// Full offline mode (Phase A3b): the sync process the desktop app starts.
//
// Environment (set by the desktop app, never by the cloud):
//   PC_LOCAL_DATABASE_URL  the PC's own PostgreSQL (embedded, 127.0.0.1)
//   PC_SYNC_CLOUD_URL      https://www.hmdinternationalgroup.com
//   PC_SYNC_COOKIE         optional saved session cookie
//   PC_SYNC_INTERVAL_MS    optional, default 60000
//   PC_LOCAL_PEOPLE_KEY    seals the cloud sessions of the people who sign in on this PC
//
// Commands arrive as JSON lines on stdin:
//   {"cmd":"signed-in","username":"...","password":"..."} somebody signed in to the ERP in the app
//   {"cmd":"login","username":"...","password":"..."}   give the copy to this account
//   {"cmd":"sync"}                                      sync now
//   {"cmd":"approve"|"discard","operationId":"..."}     decide a held entry (approve: Admin/Developer only)
//   {"cmd":"stop"}
// Events leave as JSON lines on stdout: status, progress (first copy only), cookie, login, error. The
// password never appears in an event or a log line.

import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadPcSyncPolicy } from "../../../server/offline/pcSync/tablePolicy.mjs";
import { createCloudClient } from "./cloudClient.mjs";
import { connectCloudAccount, signInFromApp } from "./connectAccount.mjs";
import { updateLocalDatabase } from "./localDatabase.mjs";
import { prepareLocalDatabase, readLocalState } from "./localStore.mjs";
import { createPeople, peopleToSignIn } from "./people.mjs";
import { pcSyncFreshness } from "./syncAgent.mjs";
import { decideUnconfirmed, outboxSummary, resolveConflict, syncCycle } from "./outbox.mjs";

const send = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

const PROGRESS_EVERY_MS = 2_000;

const signedOut = (error) => error?.detail?.status === 401 || error?.code === "PC_SYNC_LOGIN_EXPIRED";

/** The duplicate codes of held new customers and suppliers, and the id field of their candidates. */
const HELD_DUPLICATES = Object.freeze({
  PHASE9_CUSTOMER_POSSIBLE_DUPLICATE: "customerId",
  PHASE9_SUPPLIER_POSSIBLE_DUPLICATE: "supplierId",
  PHASE9_LEDGER_ACCOUNT_REVIEW: "ledgerAccountId",
});

/** The existing cloud records a held new customer or supplier looks like (at most 3), for the merge choice. */
function heldCustomerCandidates(row) {
  const idField = Object.hasOwn(HELD_DUPLICATES, row.code ?? "") ? HELD_DUPLICATES[row.code] : null;
  if (!idField || !Array.isArray(row.detail?.candidates)) return [];
  return row.detail.candidates
    .filter((c) => Number.isSafeInteger(c?.[idField]) && c[idField] > 0)
    .slice(0, 3)
    .map((c) => ({ id: c[idField], code: String(c.code ?? ""), legalName: String(c.legalName ?? c.name ?? "") }));
}

/** A held request in words: "DELETE /api/vouchers/bulk-delete" → "vouchers bulk delete". */
function heldRequestName({ method, path }) {
  if (!path) return null;
  const words = path.replace(/^\/api\/(factory\/)?/, "").replace(/[/-]+/g, " ").trim();
  return { DELETE: `Delete: ${words}`, POST: `Entry: ${words}` }[method] ?? `Change: ${words}`;
}

async function main() {
  const databaseUrl = process.env.PC_LOCAL_DATABASE_URL;
  const cloudUrl = process.env.PC_SYNC_CLOUD_URL;
  if (!databaseUrl || !cloudUrl) {
    send({ event: "error", code: "PC_AGENT_NOT_CONFIGURED" });
    process.exit(2);
  }
  if (!["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
    send({ event: "error", code: "PC_AGENT_DATABASE_NOT_LOCAL" });
    process.exit(2);
  }
  const interval = Math.max(Number(process.env.PC_SYNC_INTERVAL_MS) || 60_000, 5_000);

  await updateLocalDatabase(databaseUrl, cloudUrl);
  const local = new pg.Client({ connectionString: databaseUrl, ssl: false });
  await local.connect();
  await prepareLocalDatabase(local, loadPcSyncPolicy().redact);
  let cloud = createCloudClient(cloudUrl, { cookie: process.env.PC_SYNC_COOKIE || "" });

  const people = createPeople(local, cloudUrl, process.env.PC_LOCAL_PEOPLE_KEY || "");

  /** The cloud's schema when it differs from this app's; the app then waits for its update. */
  let newerCloudSchema = null;

  let busy = Promise.resolve();
  const serial = (work) => (busy = busy.then(work, work));

  async function status(extra = {}) {
    const state = await readLocalState(local);
    send({
      event: "status",
      copyComplete: state.copy_complete,
      lastSyncAt: state.last_sync_at,
      cloudSchema: newerCloudSchema ?? state.schema_version,
      freshness: pcSyncFreshness(state.last_sync_at),
      outbox: await outboxSummary(local),
      signInNeeded: await peopleToSignIn(local, [state.cloud_user_id ?? "", ...people.clients().keys()]),
      conflicts: (
        await local.query(
          `SELECT o.operation_id, o.kind, o.code, o.overridable, o.captured_at, o.status, o.detail, u.username,
                  o.envelope->>'method' AS method, o.envelope->>'path' AS path
             FROM pc_local.outbox o LEFT JOIN public.users u ON u.id::text = o.user_id
            WHERE o.status IN ('conflict', 'unconfirmed') ORDER BY o.id LIMIT 20`
        )
      ).rows.map((r) => ({
        operationId: r.operation_id,
        kind: r.kind,
        by: r.username ?? null,
        what: heldRequestName(r),
        code: r.code,
        overridable: r.overridable,
        capturedAt: r.captured_at,
        unconfirmed: r.status === "unconfirmed",
        // A customer or supplier held as a possible duplicate: the existing ones it may be.
        candidates: heldCustomerCandidates(r),
      })),
      ...extra,
    });
  }

  let progressSentAt = 0;
  function reportProgress({ done, total }) {
    if (Date.now() - progressSentAt < PROGRESS_EVERY_MS) return;
    progressSentAt = Date.now();
    send({ event: "progress", done, total });
  }

  async function runCycle() {
    const options = { people: people.clients(), onExpired: people.expired, onProgress: reportProgress };
    try {
      return await syncCycle(local, cloud, options);
    } catch (error) {
      // The connected account's session ran out, but they signed in on this PC since.
      const again = signedOut(error) ? await people.primary() : null;
      if (!again || again.cookie() === cloud.cookie()) throw error;
      cloud = again;
      send({ event: "cookie", cookie: cloud.cookie() });
      return syncCycle(local, cloud, options);
    }
  }

  async function syncNow() {
    if (!cloud.cookie()) return status({ needsLogin: true });
    try {
      await people.refresh();
      const report = await runCycle();
      await people.keepAlive();
      newerCloudSchema = null;
      await status({ report });
    } catch (error) {
      const code = error?.code || "PC_AGENT_SYNC_FAILED";
      if (code === "PC_LOCAL_SCHEMA_MISMATCH") newerCloudSchema = error.detail?.cloud ?? null;
      const needsLogin = signedOut(error);
      send({ event: "error", code, needsLogin });
      await status({ needsLogin });
    }
  }

  async function login(username, password) {
    try {
      const connected = await connectCloudAccount(local, cloudUrl, username, password);
      cloud = connected.cloud;
      const reset = connected.copyReset;
      // Signing in works even where the cloud does not offer PC copies: say so at once.
      const offered = await cloud.get("/api/offline/pc-sync/snapshot/start").catch(() => null);
      const code = offered?.status === 200 ? null : offered?.body?.code || "PC_SYNC_CLOUD_REFUSED";
      send({ event: "login", ok: true, copyReset: reset, code });
      send({ event: "cookie", cookie: cloud.cookie() });
      await syncNow();
    } catch (error) {
      send({ event: "login", ok: false, code: error?.code || "PC_SYNC_LOGIN_REFUSED" });
    }
  }

  async function signedIn(username, password) {
    try {
      const secret = process.env.PC_LOCAL_PEOPLE_KEY || "";
      const answer = await signInFromApp(local, cloudUrl, { username, password, cloud, secret });
      if (!answer.cloud) return;
      cloud = answer.cloud;
      send({ event: "cookie", cookie: cloud.cookie() });
    } catch (error) {
      send({ event: "error", code: error?.code || "PC_AGENT_SYNC_FAILED" });
      return;
    }
    await syncNow();
  }

  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    let command;
    try {
      command = JSON.parse(line);
    } catch {
      return send({ event: "error", code: "PC_AGENT_COMMAND_INVALID" });
    }
    if (command?.cmd === "login") serial(() => login(command.username, command.password));
    else if (command?.cmd === "signed-in" && typeof command.username === "string" && typeof command.password === "string")
      serial(() => signedIn(command.username, command.password));
    else if (command?.cmd === "sync") serial(syncNow);
    else if ((command?.cmd === "approve" || command?.cmd === "discard") && typeof command.operationId === "string") {
      serial(async () => {
        try {
          const unconfirmed = await local.query(
            "SELECT 1 FROM pc_local.outbox WHERE operation_id = $1::uuid AND status = 'unconfirmed'",
            [command.operationId]
          );
          if (unconfirmed.rowCount) {
            // An interrupted save: "approve" means send it, "discard" drops it here.
            await decideUnconfirmed(local, command.operationId, command.cmd === "approve" ? "send" : "discard");
          } else {
            const mergeInto = Number.isSafeInteger(command.mergeInto) ? command.mergeInto : null;
            await resolveConflict(local, cloud, command.operationId, command.cmd, { mergeInto });
          }
          send({ event: "decision", ok: true, operationId: command.operationId });
        } catch (error) {
          send({ event: "decision", ok: false, operationId: command.operationId, code: error?.code });
        }
        await status();
      });
    }
    else if (command?.cmd === "stop") serial(async () => process.exit(0));
    else send({ event: "error", code: "PC_AGENT_COMMAND_INVALID" });
  });
  lines.on("close", () => serial(async () => process.exit(0)));

  await serial(syncNow);
  setInterval(() => serial(syncNow), interval).unref();
  // Keep running while stdin is open.
  process.stdin.resume();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    // The desktop app keeps stderr in offline-pc.log; a failed schema build explains itself there.
    process.stderr.write(`${String(error?.stderr || error?.message || error).slice(-4000)}\n`);
    send({ event: "error", code: error?.code || "PC_AGENT_START_FAILED" });
    process.exit(1);
  });
}
