/**
 * Full offline mode, office main PC: signing in on a PC's local copy.
 *
 * With the internet up, the cloud decides: the username and password are
 * checked there, and the PC then remembers the person (a bcrypt hash of the
 * password, for signing in without internet) and keeps their cloud session
 * (sealed, peopleSessions.mjs), so their work is delivered under their own
 * account. A password the cloud refuses also stops working here. Without
 * internet the local copy decides, so only someone who signed in here before
 * gets in. Mounted only in local mode, ahead of the ordinary sign-in route.
 */
import type { Request, RequestHandler, Response } from "express";
import bcrypt from "bcryptjs";
import { logger } from "../../lib/logger";
import type { PcLocalConnection } from "./localReadOnlyGuard";
import { readPeopleSessions, savePersonSession } from "./peopleSessions.mjs";

const CLOUD_TIMEOUT_MS = 8_000;
const HASH_ROUNDS = 12;

interface CloudAnswer {
  status: number;
  body: Record<string, unknown> | null;
  cookie: string;
}
interface Settings {
  cloudUrl: string;
  secret: string;
  connect: () => Promise<PcLocalConnection>;
  fetch?: typeof fetch;
}
interface Credentials {
  username: string;
  password: string;
}

/** One request to the cloud; null when it cannot be reached. */
async function askCloud(settings: Settings, path: string, cookie: string, body?: unknown): Promise<CloudAnswer | null> {
  try {
    const res = await (settings.fetch ?? fetch)(new URL(path, settings.cloudUrl), {
      method: body === undefined ? "GET" : "POST",
      redirect: "error",
      signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS),
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(cookie ? { cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const set = res.headers.getSetCookie().map((line) => line.split(";")[0]);
    const parsed = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, body: parsed, cookie: set.length ? set.join("; ") : cookie };
  } catch {
    return null;
  }
}

const userIdIn = (answer: CloudAnswer | null) => {
  const user = answer?.body?.user as { id?: unknown } | undefined;
  const id = answer?.body?.id ?? user?.id;
  return answer?.status === 200 && typeof id === "string" ? id : null;
};

/** Someone this PC knows, whose password matches and whose cloud session still works, needs no new cloud sign-in. */
async function alreadyConnected(conn: PcLocalConnection, settings: Settings, { username, password }: Credentials) {
  const { rows } = await conn.query(
    `SELECT u.id::text AS id, l.password_hash FROM public.users u
       JOIN pc_local.local_logins l ON l.user_id = u.id::text WHERE lower(u.username) = lower($1)`,
    [username]
  );
  const known = rows[0];
  if (!known || !(await bcrypt.compare(password, String(known.password_hash)))) return false;
  const session = (await readPeopleSessions(conn, settings.secret)).find((person) => person.userId === known.id);
  if (!session) return false;
  return userIdIn(await askCloud(settings, "/api/auth/me", session.cookie)) === known.id;
}

/** Sets the password that works on this PC ("!" matches none), as the sync process does: outside the write capture. */
async function setLocalPassword(conn: PcLocalConnection, userId: string, hash: string) {
  await conn.query("BEGIN");
  try {
    await conn.query("SET LOCAL session_replication_role = replica");
    await conn.query("UPDATE public.users SET password = $2 WHERE id::text = $1", [userId, hash]);
    await conn.query("COMMIT");
  } catch (error) {
    await conn.query("ROLLBACK");
    throw error;
  }
}

async function remember(conn: PcLocalConnection, settings: Settings, userId: string, password: string, cookie: string) {
  const hash = await bcrypt.hash(password, HASH_ROUNDS);
  await conn.query(
    `INSERT INTO pc_local.local_logins (user_id, password_hash) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now()`,
    [userId, hash]
  );
  await setLocalPassword(conn, userId, hash);
  await savePersonSession(conn, settings.secret, userId, cookie);
}

/** The cloud refused this username and password: if that is the password kept here, it stops working here too. */
async function forgetRefused(conn: PcLocalConnection, { username, password }: Credentials) {
  const { rows } = await conn.query(
    `SELECT u.id::text AS id, l.password_hash FROM public.users u
       JOIN pc_local.local_logins l ON l.user_id = u.id::text WHERE lower(u.username) = lower($1)`,
    [username]
  );
  const known = rows[0];
  if (!known || !(await bcrypt.compare(password, String(known.password_hash)))) return;
  await conn.query("DELETE FROM pc_local.local_logins WHERE user_id = $1", [known.id]);
  await conn.query("DELETE FROM pc_local.cloud_sessions WHERE user_id = $1", [known.id]);
  await setLocalPassword(conn, String(known.id), "!");
}

/** The cloud could not decide (unreachable, busy or failing): the local copy does. */
const undecided = (answer: CloudAnswer | null) => !answer || answer.status === 429 || answer.status >= 500;

/** True when the ordinary local sign-in goes ahead; false when this answered the request. */
async function checkWithCloud(conn: PcLocalConnection, settings: Settings, given: Credentials, res: Response) {
  if (await alreadyConnected(conn, settings, given)) return true;
  const answer = await askCloud(settings, "/api/auth/login", "", given);
  if (!answer || undecided(answer)) return true;
  if (answer.status === 401 || answer.status === 403) {
    await forgetRefused(conn, given);
    res.status(answer.status).json(answer.body ?? { message: "Invalid credentials" });
    return false;
  }
  if (answer.status !== 200) return true;
  if (answer.body?.twoFactorRequired === true) {
    res.status(403).json({ code: "OFFLINE_PC_LOCAL_TWO_STEP_ACCOUNT" });
    return false;
  }
  const userId = userIdIn(await askCloud(settings, "/api/auth/me", answer.cookie));
  if (userId) await remember(conn, settings, userId, given.password, answer.cookie);
  return true;
}

function credentialsOf(req: Request): Credentials | null {
  const body = req.body as { username?: unknown; password?: unknown } | undefined;
  const { username, password } = body ?? {};
  return typeof username === "string" && typeof password === "string" && username && password
    ? { username, password }
    : null;
}

export function makeOfficeSignIn(settings: Settings): RequestHandler {
  return async (req, res, next) => {
    const given =
      req.method === "POST" && req.originalUrl.split("?")[0] === "/api/auth/login" ? credentialsOf(req) : null;
    if (!given) return next();
    let proceed = true;
    try {
      const conn = await settings.connect();
      try {
        proceed = await checkWithCloud(conn, settings, given, res);
      } finally {
        conn.release();
      }
    } catch (error) {
      // The local sign-in still decides on its own.
      logger.error("[pc-local] sign-in could not be checked with the cloud", { error: String(error) });
    }
    if (proceed && !res.headersSent) next();
  };
}
