import { createHmac, randomInt } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { onlineOrderTransaction, reserveOnlineOrder } from "./onlineOrders";

export const phoneChallengeInput = z
  .object({
    action: z.literal("request-code"),
    requestId: z.string().uuid(),
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  })
  .strict();
export const verificationCode = z.string().regex(/^\d{6}$/);
type Challenge = z.infer<typeof phoneChallengeInput>;
export const phoneVerificationError = "Phone verification required";
export const phoneRateLimitError = "Phone verification rate limit";

function digest(secret: string, company: number, phone: string, requestId: string, code: string) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["retail-order-otp-v1", company, phone, requestId, code]))
    .digest("hex");
}

export async function requestOrderPhoneCode(
  pool: Pool,
  company: number,
  input: Challenge,
  secret: string,
  sendCode: (phone: string, code: string) => Promise<boolean>
) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const created = await onlineOrderTransaction(pool, async (client) => {
    // Serialize issuance across this tenant, including competing worker processes.
    await client.query("SELECT pg_advisory_xact_lock(16404503,$1::int)", [company]);
    const active = await client.query("SELECT 1 FROM companies WHERE id=$1 AND active AND company_type='retail'", [
      company,
    ]);
    if (!active.rowCount) throw new Error(phoneVerificationError);
    const existing = await client.query(
      "SELECT 1 FROM retail_online_phone_challenges WHERE company_id=$1 AND request_id=$2",
      [company, input.requestId]
    );
    if (existing.rowCount) return false;
    const limits = await client.query<{
      recent: number;
      hourly: number;
      daily: number;
      tenant_recent: number;
      tenant_daily: number;
    }>(
      `SELECT count(*) FILTER (WHERE phone=$2 AND created_at>statement_timestamp()-interval '60 seconds')::int AS recent,
        count(*) FILTER (WHERE phone=$2 AND created_at>statement_timestamp()-interval '1 hour')::int AS hourly,
        count(*) FILTER (WHERE phone=$2)::int AS daily,
        count(*) FILTER (WHERE created_at>statement_timestamp()-interval '10 minutes')::int AS tenant_recent,
        count(*)::int AS tenant_daily
       FROM retail_online_phone_challenges WHERE company_id=$1 AND created_at>statement_timestamp()-interval '24 hours'`,
      [company, input.phone]
    );
    const counts = limits.rows[0];
    if (
      counts.recent ||
      counts.hourly >= 3 ||
      counts.daily >= 10 ||
      counts.tenant_recent >= 30 ||
      counts.tenant_daily >= 200
    ) {
      throw new Error(phoneRateLimitError);
    }
    await client.query(
      `UPDATE retail_online_phone_challenges SET revoked_at=statement_timestamp()
      WHERE company_id=$1 AND phone=$2 AND consumed_at IS NULL AND revoked_at IS NULL`,
      [company, input.phone]
    );
    await client.query(
      `INSERT INTO retail_online_phone_challenges(company_id,request_id,phone,code_hash)
      VALUES ($1,$2,$3,$4)`,
      [company, input.requestId, input.phone, digest(secret, company, input.phone, input.requestId, code)]
    );
    return true;
  });
  // No retry or provider call for a repeated request ID. No code in responses/logs.
  if (!created) return true;
  return sendCode(input.phone, code).catch(() => false);
}

async function confirmCode(pool: Pool, company: number, phone: string, requestId: string, hash: string) {
  // A failed guess is committed independently of reservation rollback.
  const result = await pool.query<{ valid: boolean }>(
    `UPDATE retail_online_phone_challenges SET
      attempts=CASE WHEN code_hash=$4 THEN attempts ELSE attempts+1 END,
      verified_at=CASE WHEN code_hash=$4 THEN coalesce(verified_at,statement_timestamp()) ELSE verified_at END
     WHERE company_id=$1 AND request_id=$2 AND phone=$3 AND revoked_at IS NULL
       AND ((consumed_at IS NULL AND expires_at>statement_timestamp() AND attempts<5)
         OR (consumed_at IS NOT NULL AND consumed_at>statement_timestamp()-interval '48 hours' AND code_hash=$4))
     RETURNING code_hash=$4 AS valid`,
    [company, requestId, phone, hash]
  );
  if (!result.rows[0]?.valid) throw new Error(phoneVerificationError);
}

function consumeCode(hash: string) {
  return async (client: PoolClient, company: number, phone: string, requestId: string) => {
    // Same transaction as stock and order insert. A failed reservation cannot consume the code.
    const result = await client.query(
      `UPDATE retail_online_phone_challenges SET consumed_at=coalesce(consumed_at,statement_timestamp())
       WHERE company_id=$1 AND request_id=$2 AND phone=$3 AND code_hash=$4
       AND verified_at IS NOT NULL AND revoked_at IS NULL
       AND ((consumed_at IS NULL AND expires_at>statement_timestamp() AND attempts<5)
         OR (consumed_at IS NOT NULL AND consumed_at>statement_timestamp()-interval '48 hours'
             AND EXISTS (SELECT 1 FROM retail_online_orders o WHERE o.company_id=$1 AND o.request_id=$2)))`,
      [company, requestId, phone, hash]
    );
    if (!result.rowCount) throw new Error(phoneVerificationError);
  };
}

export async function reserveVerifiedOnlineOrder(
  pool: Pool,
  company: number,
  input: { phone: string; requestId: string },
  code: string,
  secret: string
) {
  const hash = digest(secret, company, input.phone, input.requestId, verificationCode.parse(code));
  await confirmCode(pool, company, input.phone, input.requestId, hash);
  return reserveOnlineOrder(pool, company, input, consumeCode(hash));
}

export async function purgeOldPhoneChallenges(pool: Pool) {
  await pool.query(
    `DELETE FROM retail_online_phone_challenges WHERE created_at<statement_timestamp()-interval '49 hours'`
  );
}
