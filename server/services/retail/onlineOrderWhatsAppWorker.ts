import type { Pool } from "pg";
import { buildOrderPhotoSheet } from "./onlineOrderPhotoSheet";
import {
  configuredDestinations,
  sendOrderNotification,
  type Destination,
  type DeliveryResult,
} from "./onlineOrderWhatsAppTransport";
import { getWaSettings, type WaSettings } from "../whatsappSettingsStore";

type Claim = { company_id: number; order_id: string; message: string; attempts: number };

// A crash after the claim may have sent the message. Never replay that claim.
async function closeStaleWork(pool: Pool) {
  await pool.query(`UPDATE retail_online_whatsapp_outbox SET state='uncertain',
    finished_at=statement_timestamp(),result_code='worker_interrupted'
    WHERE state='sending' AND started_at<statement_timestamp()-interval '5 minutes'`);
  await pool.query(`UPDATE retail_online_whatsapp_outbox n SET state='skipped',
    finished_at=statement_timestamp(),result_code='order_no_longer_pending'
    FROM retail_online_orders o WHERE n.company_id=o.company_id AND n.order_id=o.id
    AND n.state='queued' AND (o.status<>'pending' OR o.expires_at<=statement_timestamp())`);
}

async function claim(pool: Pool, company: number, destination: Destination): Promise<Claim | undefined> {
  const result = await pool.query<Claim>(
    `WITH due AS (
      SELECT n.company_id,n.order_id FROM retail_online_whatsapp_outbox n
      JOIN retail_online_orders o ON o.company_id=n.company_id AND o.id=n.order_id
      JOIN companies c ON c.id=n.company_id AND c.active AND c.company_type='retail'
      WHERE n.company_id=$1 AND n.state='queued' AND n.next_attempt_at<=statement_timestamp()
        AND o.status='pending' AND o.expires_at>statement_timestamp()
        AND (n.chat_id IS NULL OR (n.chat_id=$2 AND n.instance_id=$3))
      ORDER BY n.next_attempt_at,n.order_id LIMIT 1 FOR UPDATE OF n SKIP LOCKED
    ) UPDATE retail_online_whatsapp_outbox n SET state='sending',chat_id=$2,instance_id=$3,
      attempts=n.attempts+1,started_at=statement_timestamp()
      FROM due WHERE n.company_id=due.company_id AND n.order_id=due.order_id
      RETURNING n.company_id,n.order_id,n.message,n.attempts`,
    [company, destination.chatId, destination.instanceId]
  );
  return result.rows[0];
}

async function recordOutcome(pool: Pool, row: Claim, result: DeliveryResult) {
  const retry = result.state === "queued" && row.attempts < 3;
  const state = result.state === "queued" && !retry ? "failed" : result.state;
  await pool.query(
    `UPDATE retail_online_whatsapp_outbox SET state=$3,result_code=$4,provider_message_id=$5,
      next_attempt_at=statement_timestamp()+interval '2 minutes',
      finished_at=CASE WHEN $3='queued' THEN NULL ELSE statement_timestamp() END
      WHERE company_id=$1 AND order_id=$2 AND state='sending' AND attempts=$6`,
    [
      row.company_id,
      row.order_id,
      state,
      result.code,
      result.state === "accepted" ? result.idMessage : null,
      row.attempts,
    ]
  );
}

export async function runOrderNotificationTick(
  pool: Pool,
  env: NodeJS.ProcessEnv = process.env,
  dependencies: {
    settings: () => Promise<WaSettings | null>;
    send: typeof sendOrderNotification;
    photo?: typeof buildOrderPhotoSheet;
  } = { settings: getWaSettings, send: sendOrderNotification }
) {
  const destinations = configuredDestinations(env);
  if (!destinations.size) return 0;
  await closeStaleWork(pool);
  const settings = await dependencies.settings();
  if (!settings?.enabled || !settings.apiToken) return 0;
  let count = 0;
  for (const [company, destination] of destinations) {
    if (settings.instanceId !== destination.instanceId) continue;
    // Bounded work per tick, no external call while a database transaction is held.
    const row = await claim(pool, company, destination);
    if (!row) continue;
    const photo = await (dependencies.photo ?? buildOrderPhotoSheet)(pool, company, row.order_id).catch(() => null);
    const result = await dependencies
      .send(settings, destination, row.message, undefined, photo)
      .catch((): DeliveryResult => ({ state: "uncertain", code: "worker_send_unknown" }));
    await recordOutcome(pool, row, result);
    count++;
    if (count >= 10) break;
  }
  return count;
}
