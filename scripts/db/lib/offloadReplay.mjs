// Reviewed, data-only correction. The private plan never goes into source control.
// The numbered migration owns the transaction, history row and advisory lock.
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import Decimal from "decimal.js";

export const replayDigest = "f906803adcda153bb5878700a2d82b1e052538c576747a524d76919ff09235c0";
const hash = (x) => createHash("sha256").update(x).digest("hex");
const canonical = (x) =>
  x && typeof x === "object"
    ? Object.fromEntries(
        Object.keys(x)
          .sort()
          .map((k) => [k, canonical(x[k])])
      )
    : x;

export function readPlan(env) {
  if (!env.ERP_OFFLOAD_REPLAY_01) return null;
  const value = Array.from(
    { length: 16 },
    (_, i) => env["ERP_OFFLOAD_REPLAY_" + String(i + 1).padStart(2, "0")] || ""
  ).join("");
  const raw = gunzipSync(Buffer.from(value, "base64"), { maxOutputLength: 250000 });
  if (hash(raw) !== replayDigest) throw Error("Unapproved offload plan");
  const plan = JSON.parse(raw);
  // Keep cost-neutral sales in the reconciliation, outside the write set.
  if (plan.unchanged.some((r) => r[7] !== r[8] || r[9] !== r[10] || r[11] !== r[12])) {
    throw Error("Expected a cost-neutral line");
  }
  return plan;
}

// Derive the new proof from the original immutable images. Keep both in the audit log.
export function replayEvidence(images, rows) {
  const byItem = new Map(rows.map((row) => [row[2], row]));
  if (byItem.size !== images.length) throw Error("Incomplete receipt");
  return images.map(({ digest, ...image }) => {
    const row = byItem.get(image.stockItemId);
    if (
      hash(JSON.stringify(canonical(image))) !== digest ||
      !row ||
      image.companyId !== row[0] ||
      image.receiptId !== row[1] ||
      image.locationId !== row[3] ||
      image.movementId !== row[4] ||
      !new Decimal(image.receivedQuantity).eq(row[5]) ||
      !new Decimal(image.settlement?.grossValue ?? image.receivedValue).eq(row[6])
    )
      throw Error("Original receipt proof changed");
    byItem.delete(image.stockItemId);
    const before = new Decimal(row[8]),
      after = new Decimal(row[10]);
    const gross = new Decimal(row[7]),
      variance = new Decimal(row[11]);
    if (!after.sub(before).plus(variance).eq(gross)) throw Error("Stock proof is unbalanced");
    const data = {
      ...image,
      receivedValue: after.minus(before).toFixed(2),
      before: { ...image.before, totalValue: before.toFixed(2), costMemory: new Decimal(row[9]).toFixed(7) },
      after: { ...image.after, totalValue: after.toFixed(2), costMemory: after.div(image.after.quantity).toFixed(7) },
    };
    if (image.settlement) data.settlement = { grossValue: gross.toFixed(2), cogsVariance: variance.toFixed(2) };
    return { ...data, digest: hash(JSON.stringify(canonical(data))) };
  });
}

export async function stageReplay(client, env) {
  const plan = readPlan(env);
  if (!plan) return;
  await client.query("CREATE TEMP TABLE reviewed_offload_input (plan jsonb, proof jsonb) ON COMMIT DROP");
  const proof = {};
  for (const id of new Set(plan.receipts.map((r) => r[1]))) {
    const result = await client.query(
      "SELECT payload->'stockEvidence' images FROM intercompany_audit_events WHERE event_key=$1",
      ["ic-destination-stock-received:" + id]
    );
    proof[id] = replayEvidence(
      result.rows[0].images,
      plan.receipts.filter((r) => r[1] === id)
    );
  }
  await client.query("INSERT INTO pg_temp.reviewed_offload_input VALUES ($1,$2)", [
    JSON.stringify(plan),
    JSON.stringify(proof),
  ]);
}
