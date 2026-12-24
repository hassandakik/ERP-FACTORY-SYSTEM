/**
 * Storage for authenticator-app two-factor sign-in (migration 0104).
 *
 * Secrets arrive and leave sealed (server/security/twoFactorSecretBox.ts);
 * recovery codes arrive as hashes. Using a code and using a recovery code are
 * single atomic UPDATEs, so two simultaneous sign-ins cannot both spend the
 * same one.
 */
import type { Pool } from "pg";

type StorePool = Pick<Pool, "query" | "connect">;

async function appPool(): Promise<StorePool> {
  const { pool } = await import("../../db");
  return pool;
}

export interface TwoFactorEnrollment {
  secretCiphertext: string;
  lastUsedStep: number;
}

export async function getTwoFactorEnrollment(userId: string, pool?: StorePool): Promise<TwoFactorEnrollment | null> {
  const { rows } = await (pool ?? (await appPool())).query<{ secret_ciphertext: string; last_used_step: string }>(
    `SELECT secret_ciphertext, last_used_step FROM user_two_factor WHERE user_id = $1`,
    [userId]
  );
  return rows[0] ? { secretCiphertext: rows[0].secret_ciphertext, lastUsedStep: Number(rows[0].last_used_step) } : null;
}

/**
 * Saves a first confirmed enrolment and its recovery codes, in one transaction.
 * False when the account already has one: a second sign-in that started
 * setting up at the same time must not replace the authenticator (and the
 * recovery codes) the first one just saved. Removing it is DELETE /api/auth/2fa
 * (the user) or DELETE /api/admin/users/:userId/two-factor (an admin).
 */
export async function saveTwoFactorEnrollment(
  input: { userId: string; secretCiphertext: string; confirmedStep: number; recoveryCodeHashes: string[] },
  pool?: StorePool
): Promise<boolean> {
  const client = await (pool ?? (await appPool())).connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO user_two_factor (user_id, secret_ciphertext, enabled_at, last_used_step)
       VALUES ($1, $2, now(), $3)
       ON CONFLICT (user_id) DO NOTHING`,
      [input.userId, input.secretCiphertext, input.confirmedStep]
    );
    if ((inserted.rowCount ?? 0) !== 1) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(`DELETE FROM user_two_factor_recovery_codes WHERE user_id = $1`, [input.userId]);
    for (const hash of input.recoveryCodeHashes) {
      await client.query(`INSERT INTO user_two_factor_recovery_codes (user_id, code_hash) VALUES ($1, $2)`, [
        input.userId,
        hash,
      ]);
    }
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Records that a code for this time step was used. False when the step (or a
 * later one) was already used: the same code must not sign in twice.
 */
export async function claimTotpStep(userId: string, step: number, pool?: StorePool): Promise<boolean> {
  const { rowCount } = await (pool ?? (await appPool())).query(
    `UPDATE user_two_factor SET last_used_step = $2 WHERE user_id = $1 AND last_used_step < $2`,
    [userId, step]
  );
  return (rowCount ?? 0) === 1;
}

/** Spends one unused recovery code; false when it does not exist or was used. */
export async function consumeRecoveryCode(userId: string, codeHash: string, pool?: StorePool): Promise<boolean> {
  const { rowCount } = await (pool ?? (await appPool())).query(
    `UPDATE user_two_factor_recovery_codes SET used_at = now()
      WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL`,
    [userId, codeHash]
  );
  return (rowCount ?? 0) === 1;
}

export async function countUnusedRecoveryCodes(userId: string, pool?: StorePool): Promise<number> {
  const { rows } = await (pool ?? (await appPool())).query<{ count: string }>(
    `SELECT count(*) AS count FROM user_two_factor_recovery_codes WHERE user_id = $1 AND used_at IS NULL`,
    [userId]
  );
  return Number(rows[0]?.count ?? 0);
}

/** Removes the enrolment and its recovery codes; the user enrols again at next sign-in. */
export async function resetTwoFactor(userId: string, pool?: StorePool): Promise<boolean> {
  const db = pool ?? (await appPool());
  await db.query(`DELETE FROM user_two_factor_recovery_codes WHERE user_id = $1`, [userId]);
  const { rowCount } = await db.query(`DELETE FROM user_two_factor WHERE user_id = $1`, [userId]);
  return (rowCount ?? 0) > 0;
}

export interface TwoFactorStatus {
  enabledAt: Date;
  recoveryCodesRemaining: number;
}

/** When the account set up its authenticator, and how many recovery codes are left; null when none. */
export async function getTwoFactorStatus(userId: string, pool?: StorePool): Promise<TwoFactorStatus | null> {
  const { rows } = await (pool ?? (await appPool())).query<{ enabled_at: Date; remaining: string }>(
    `SELECT t.enabled_at,
            (SELECT count(*) FROM user_two_factor_recovery_codes c WHERE c.user_id = t.user_id AND c.used_at IS NULL)
              AS remaining
       FROM user_two_factor t WHERE t.user_id = $1`,
    [userId]
  );
  return rows[0] ? { enabledAt: rows[0].enabled_at, recoveryCodesRemaining: Number(rows[0].remaining) } : null;
}

/**
 * Replaces every recovery code of an enrolled account in one transaction, so
 * the old set stops working at the moment the new one is saved. False when
 * the account has no authenticator (it was removed meanwhile).
 */
export async function replaceRecoveryCodes(userId: string, codeHashes: string[], pool?: StorePool): Promise<boolean> {
  const client = await (pool ?? (await appPool())).connect();
  try {
    await client.query("BEGIN");
    const enrolled = await client.query(`SELECT 1 FROM user_two_factor WHERE user_id = $1 FOR UPDATE`, [userId]);
    if ((enrolled.rowCount ?? 0) !== 1) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(`DELETE FROM user_two_factor_recovery_codes WHERE user_id = $1`, [userId]);
    for (const hash of codeHashes) {
      await client.query(`INSERT INTO user_two_factor_recovery_codes (user_id, code_hash) VALUES ($1, $2)`, [
        userId,
        hash,
      ]);
    }
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
