// Full offline mode: signing the PC's copy in to the cloud.
//
// connectCloudAccount gives the copy to an account ("Change the account of this
// copy"). The new person signs in on a separate client. The PC adopts that session
// only once the account is accepted (bindCloudAccount refuses another account
// while the current one still has entries to send); otherwise the new session
// is signed out and the PC keeps delivering as the person already connected.

import bcrypt from "bcryptjs";
import { savePersonSession } from "../../../server/offline/pcLocal/peopleSessions.mjs";
import { createCloudClient } from "./cloudClient.mjs";
import { readLocalState } from "./localStore.mjs";
import { bindCloudAccount, rememberLocalLogin } from "./syncAgent.mjs";

/**
 * @returns {Promise<{ cloud: ReturnType<typeof createCloudClient>, userId: string, copyReset: boolean }>}
 */
export async function connectCloudAccount(local, cloudUrl, username, password, { fetch } = {}) {
  const candidate = createCloudClient(cloudUrl, fetch ? { fetch } : {});
  const userId = await candidate.login(String(username ?? ""), String(password ?? ""));
  return adopt(local, candidate, userId, password);
}

async function adopt(local, candidate, userId, password) {
  let copyReset;
  try {
    copyReset = await bindCloudAccount(local, userId);
  } catch (error) {
    await candidate.post("/api/auth/logout").catch(() => undefined);
    throw error;
  }
  await rememberLocalLogin(local, userId, String(password));
  return { cloud: candidate, userId, copyReset };
}

/** Whether this is the copy's own account, with the password kept here and a sign-in the cloud still accepts. */
async function stillConnected(local, cloud, accountId, username, password) {
  if (!accountId || !cloud.cookie()) return false;
  const { rows } = await local.query(
    `SELECT l.password_hash FROM public.users u JOIN pc_local.local_logins l ON l.user_id = u.id::text
      WHERE u.id::text = $1 AND lower(u.username) = lower($2)`,
    [accountId, username]
  );
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) return false;
  const me = await cloud.get("/api/auth/me").catch(() => null);
  return me?.status === 200 && (me.body?.id ?? me.body?.user?.id) === accountId;
}

/**
 * Somebody signed in to the ERP in the app. The first one gives the copy its
 * account. That account signing in again renews the copy's sign-in. Anyone else
 * never takes the copy over: the PC remembers them, so they can sign in without
 * internet and their work is sent under their own account.
 *
 * @param {import("pg").Client | import("pg").PoolClient} local
 * @param {string} cloudUrl
 * @param {{ username: string, password: string, cloud: ReturnType<typeof createCloudClient>, secret: string, fetch?: typeof fetch }} signIn
 * @returns {Promise<{ cloud: ReturnType<typeof createCloudClient> | null }>} the copy's new cloud client, if it changed
 */
export async function signInFromApp(local, cloudUrl, { username, password, cloud, secret, fetch }) {
  const { cloud_user_id: accountId } = await readLocalState(local);
  if (await stillConnected(local, cloud, accountId, username, password)) return { cloud: null };
  const candidate = createCloudClient(cloudUrl, fetch ? { fetch } : {});
  const userId = await candidate.login(username, password);
  if (!accountId || accountId === userId) return { cloud: (await adopt(local, candidate, userId, password)).cloud };
  await rememberLocalLogin(local, userId, password);
  if (secret) await savePersonSession(local, secret, userId, candidate.cookie());
  return { cloud: null };
}
