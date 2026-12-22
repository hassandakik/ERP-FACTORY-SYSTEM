import Decimal from "decimal.js";
import type { PoolClient } from "pg";
import type { FactoryBinding } from "hmd-system-connector/factory";
import { digest, exact, factoryAdmin, lookup, mutation, one, scoped } from "./moduleSupport";

type Day = { date: string };
async function session(db: PoolClient, c: number, { date }: Day) {
  const s = await one<{ id: number; ended: boolean; version: string }>(
    db,
    "select id,production_ended_at is not null ended,xmin::text version from factory_production_sessions where company_id=$1 and session_date=$2 for update",
    [c, date]
  );
  const totals = await one<{ n: number; kg: string; state: string }>(
    db,
    `select count(*)::int n,coalesce(sum(weight_kg),0)::text kg,md5(string_agg(id::text||':'||xmin::text,',' order by id)) state from factory_bales where company_id=$1 and stock_entry_date=$2 and deleted_at is null`,
    [c, date]
  );
  return scoped(
    c,
    { date, status: s.ended ? "ended" : "open", baleCount: totals.n, totalWeightKg: exact(totals.kg, 3) },
    [s, totals]
  );
}
const end = mutation("production_end", factoryAdmin, async (db, c, r: Day, actor) => {
  const s = await session(db, c, r);
  if (s.status !== "open" || !s.baleCount) return null;
  return {
    table: "factory_production_sessions",
    effect: {
      companyId: c,
      revision: s.revision,
      sourceKey: "production-end:" + c + ":" + r.date,
      date: r.date,
      before: "open",
      after: "ended",
      baleCount: s.baleCount,
      totalWeightKg: s.totalWeightKg,
    },
    async save() {
      const row = await one<{ id: number }>(
        db,
        "update factory_production_sessions set production_ended_at=now(),production_ended_by=$3,updated_at=now() where company_id=$1 and session_date=$2 and production_ended_at is null returning id",
        [c, r.date, actor.employeeId]
      );
      const after = await session(db, c, r);
      if (after.status !== "ended" || after.baleCount !== s.baleCount || after.totalWeightKg !== s.totalWeightKg)
        throw Error("Production changed");
      return row.id;
    },
  };
});
type Bale = {
  baleId: number;
  reference: string;
  productId: number;
  weightKg: string;
  status: string;
  pressingBatchId: number;
};
const baleFields =
  'id "baleId",reference_number reference,product_id "productId",weight_kg "weightKg",status,pressing_batch_id "pressingBatchId"';
export async function bale(db: PoolClient, c: number, r: { reference: string }) {
  const row = await one<Bale>(
    db,
    "select " +
      baleFields +
      " from factory_bales where company_id=$1 and reference_number=$2 and deleted_at is null limit 2",
    [c, r.reference]
  );
  return scoped(c, { ...row, weightKg: exact(row.weightKg, 3) });
}
export async function pressing(db: PoolClient, c: number, { pressingBatchId }: { pressingBatchId: number }) {
  const batch = await one<{ status: string; expected_count: number }>(
    db,
    "select status,expected_count from factory_pressing_batches where company_id=$1 and id=$2 for update",
    [c, pressingBatchId]
  );
  const { rows } = await db.query<Bale>(
    "select " +
      baleFields +
      " from factory_bales where company_id=$1 and pressing_batch_id=$2 and deleted_at is null order by id limit 101 for update",
    [c, pressingBatchId]
  );
  if (
    rows.length > 100 ||
    rows.length !== batch.expected_count ||
    rows.some((b) => !["PENDING_PRESSING", "IN_STOCK", "RESERVED_FOR_DISPATCH", "SOLD"].includes(b.status))
  )
    throw Error("Incomplete batch");
  const pendingBales = rows
    .filter((b) => b.status === "PENDING_PRESSING")
    .map(({ baleId, reference, productId, weightKg }) => ({
      baleId,
      reference,
      productId,
      weightKg: exact(weightKg, 3),
    }));
  return scoped(
    c,
    { pressingBatchId, status: batch.status, pendingBales, finalizedCount: rows.length - pendingBales.length },
    [batch, rows]
  );
}
type Batch = { productId: number; quantity: number; weightPerBaleKg: string; clientReference: string };
const labels = mutation("bale_batch_create", factoryAdmin, async (db, c, r: Batch) => {
  await db.query("select pg_advisory_xact_lock($1,-101)", [c]);
  const product = await one<{ id: number; code: string; name: string; article_code: string }>(
    db,
    "select id,code,name,article_code from factory_bale_products where company_id=$1 and id=$2 and active and deleted_at is null for share",
    [c, r.productId]
  );
  const seq = await db.query<{ next_number: number }>(
    "select next_number from factory_bale_sequences where company_id=$1 for update",
    [c]
  );
  if (seq.rows.length > 1) return null;
  const sequenceStart = seq.rows[0]?.next_number ?? 200000,
    sequenceEnd = sequenceStart + r.quantity - 1;
  const referenceNumbers = Array.from(
    { length: r.quantity },
    (_, i) => "REF" + String(sequenceStart + i).padStart(6, "0")
  );
  if (
    (
      await db.query("select 1 from factory_bales where company_id=$1 and reference_number=any($2) limit 1", [
        c,
        referenceNumbers,
      ])
    ).rowCount
  )
    return null;
  const weightPerBaleKg = exact(r.weightPerBaleKg, 3);
  return {
    table: "factory_pressing_batches",
    effect: {
      companyId: c,
      revision: digest([product, sequenceStart]),
      sourceKey: "bale-batch:" + c + ":" + r.clientReference,
      productId: r.productId,
      quantity: r.quantity,
      weightPerBaleKg,
      totalWeightKg: new Decimal(weightPerBaleKg).times(r.quantity).toFixed(3),
      sequenceStart,
      sequenceEnd,
      referenceNumbers,
      status: "PENDING_PRESSING",
    },
    async save() {
      await db.query(
        seq.rows.length
          ? "update factory_bale_sequences set next_number=$2 where company_id=$1"
          : "insert into factory_bale_sequences(company_id,next_number) values($1,$2)",
        [c, sequenceEnd + 1]
      );
      const { id } = await one<{ id: number }>(
        db,
        "insert into factory_pressing_batches(company_id,product_id,expected_count,status) values($1,$2,$3,'PENDING') returning id",
        [c, r.productId, r.quantity]
      );
      await db.query(
        `insert into factory_bales(company_id,pressing_batch_id,product_id,bale_code,reference_number,article_code,product_name,weight_kg,status)
 select $1,$2,$3,$4,ref,$5,$6,$7,'PENDING_PRESSING' from unnest($8::text[]) as ref`,
        [c, id, r.productId, product.code, product.article_code, product.name, weightPerBaleKg, referenceNumbers]
      );
      const after = await pressing(db, c, { pressingBatchId: id });
      if (
        after.pendingBales.length !== r.quantity ||
        after.pendingBales.some(
          (b, i) => b.reference !== referenceNumbers[i] || b.weightKg !== weightPerBaleKg || b.productId !== r.productId
        )
      )
        throw Error("Bale mismatch");
      return id;
    },
  };
});
type Sack = { itemId: number };
async function sacks(db: PoolClient, c: number, { itemId }: Sack) {
  const row = await one<{
    quantity: string;
    pack_qty: number | null;
    pcs_per_pack: number | null;
    unit_price: string;
    version: string;
  }>(
    db,
    "select quantity,pack_qty,pcs_per_pack,unit_price,xmin::text version from factory_sheets_sacks where company_id=$1 and id=$2 for update",
    [c, itemId]
  );
  if ((row.pack_qty === null) !== (row.pcs_per_pack === null)) throw Error("Incomplete pack configuration");
  return scoped(
    c,
    {
      itemId,
      pieces: Number(exact(row.quantity, 0)),
      unitPrice: exact(row.unit_price),
      ...(row.pack_qty === null ? {} : { packs: row.pack_qty, pcsPerPack: row.pcs_per_pack }),
    },
    [itemId, row]
  );
}
const move = mutation(
  "sacks_move",
  factoryAdmin,
  async (db, c, r: Sack & { direction: "IN" | "OUT"; pieces: number; packs?: number; reason: string }) => {
    const planned = await sackAdjustment(db, c, r);
    if (!planned) return null;
    const { s, afterPieces, afterPacks } = planned;
    return {
      table: "factory_sheets_sacks",
      effect: {
        companyId: c,
        revision: s.revision,
        sourceKey: "sacks-move:" + c + ":" + r.itemId + ":" + s.revision,
        itemId: r.itemId,
        direction: r.direction,
        beforePieces: s.pieces,
        afterPieces,
        unitPrice: s.unitPrice,
        logPieces: r.pieces,
        ...(s.packs === undefined ? {} : { beforePacks: s.packs, afterPacks, pcsPerPack: s.pcsPerPack }),
        ...(r.packs ? { logPacks: r.packs } : {}),
      },
      async save() {
        await db.query(
          "update factory_sheets_sacks set quantity=$3,pack_qty=$4,updated_at=now() where company_id=$1 and id=$2",
          [c, r.itemId, afterPieces, s.packs === undefined ? null : afterPacks]
        );
        await one(
          db,
          `insert into factory_sheets_sacks_log(company_id,item_id,item_name,item_type,action,pieces,packs,unit_price,total_value,notes)
 select company_id,id,name,type,$3,$4::numeric,$5,unit_price,$4::numeric*unit_price,$6 from factory_sheets_sacks where company_id=$1 and id=$2 returning id`,
          [c, r.itemId, r.direction, r.pieces, r.packs ?? null, r.reason]
        );
        const after = await sacks(db, c, r);
        if (after.pieces !== afterPieces || (after.packs ?? 0) !== afterPacks || after.unitPrice !== s.unitPrice)
          throw Error("Movement mismatch");
        return r.itemId;
      },
    };
  }
);
export async function bonus(db: PoolClient, c: number, r: Day & { workerId: number }) {
  const row = await one<{ reviewId: number; amount: string; status: string }>(
    db,
    `select v.id "reviewId",v.bonus_amount amount,case when p.status='POSTED' then 'paid' else v.status end status
 from factory_target_bonus_reviews v join factory_workers w on w.id=v.worker_id and w.company_id=v.company_id
 join companies co on co.id=v.company_id and co.base_currency='USD'
 left join factory_target_bonus_payments p on p.review_id=v.id and p.company_id=v.company_id
 where v.company_id=$1 and v.worker_id=$2 and v.production_date=$3 and coalesce(p.currency_code,'USD')='USD' for share of v`,
    [c, r.workerId, r.date]
  );
  return scoped(c, { workerId: r.workerId, date: r.date, ...row, amount: exact(row.amount), currency: "USD" });
}
export const factoryModules: FactoryBinding<unknown>[] = [
  lookup("production_read", factoryAdmin, session),
  lookup("bale_read", factoryAdmin, bale),
  lookup("pressing_read", factoryAdmin, pressing),
  lookup("sacks_read", factoryAdmin, sacks),
  lookup("bonus_read", factoryAdmin, bonus),
  end,
  labels,
  move,
];

async function sackAdjustment(
  db: Parameters<typeof sacks>[0],
  c: number,
  r: Sack & { direction: "IN" | "OUT"; pieces: number; packs?: number }
) {
  const s = await sacks(db, c, r),
    sign = r.direction === "IN" ? 1 : -1;
  const afterPieces = s.pieces + sign * r.pieces,
    afterPacks = (s.packs ?? 0) + sign * (r.packs ?? 0);
  const packSize = s.pcsPerPack ?? 0;
  if (
    afterPieces < 0 ||
    afterPacks < 0 ||
    afterPacks * packSize > afterPieces ||
    (r.packs && r.packs * packSize !== r.pieces)
  )
    return null;
  return { s, afterPieces, afterPacks };
}
