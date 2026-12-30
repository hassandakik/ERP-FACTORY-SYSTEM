// Full offline mode, office main PC: the cloud clients of everyone who signed
// in on this PC, for delivering each person's work under their own account.

import {
  markPersonSessionExpired,
  readPeopleSessions,
} from "../../../server/offline/pcLocal/peopleSessions.mjs";
import { createCloudClient } from "./cloudClient.mjs";
import { readLocalState } from "./localStore.mjs";

/** A cloud session ends after 24 hours without use; each is used at least this often. */
const KEEP_ALIVE_MS = 30 * 60_000;

export function createPeople(local, cloudUrl, secret, { fetch, now = Date.now } = {}) {
  const clients = new Map();
  const usedAt = new Map();

  async function expired(userId) {
    clients.delete(userId);
    await markPersonSessionExpired(local, userId);
  }

  async function refresh() {
    const sessions = secret ? await readPeopleSessions(local, secret) : [];
    const current = new Set(sessions.map((s) => s.userId));
    for (const userId of clients.keys()) if (!current.has(userId)) clients.delete(userId);
    for (const { userId, cookie } of sessions) {
      if (clients.get(userId)?.cookie() === cookie) continue;
      clients.set(userId, createCloudClient(cloudUrl, { cookie, ...(fetch ? { fetch } : {}) }));
      usedAt.set(userId, now());
    }
  }

  return {
    refresh,
    clients: () => clients,
    expired,
    /** The connected account's own newer session, when it signed in on this PC again. */
    async primary() {
      const state = await readLocalState(local);
      return clients.get(state.cloud_user_id) ?? null;
    },
    async keepAlive() {
      for (const [userId, client] of [...clients]) {
        if (now() - (usedAt.get(userId) ?? 0) < KEEP_ALIVE_MS) continue;
        const answer = await client.get("/api/auth/me").catch(() => null);
        if (answer?.status === 401) await expired(userId);
        else if (answer) usedAt.set(userId, now());
      }
    },
  };
}

/** People with entries to send whose cloud session ran out: they sign in on this PC again. */
export async function peopleToSignIn(local, connected) {
  const { rows } = await local.query(
    `SELECT o.user_id, COALESCE(max(u.username), o.user_id) AS username, count(*)::int AS entries
       FROM pc_local.outbox o LEFT JOIN public.users u ON u.id::text = o.user_id
      WHERE o.status IN ('pending', 'waiting') AND o.user_id <> ALL($1::text[])
      GROUP BY o.user_id ORDER BY 2`,
    [connected]
  );
  return rows.map((row) => ({ username: String(row.username), entries: row.entries }));
}
