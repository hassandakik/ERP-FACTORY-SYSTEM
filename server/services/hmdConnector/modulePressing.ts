import type { PoolClient } from "pg";

import Decimal from "decimal.js";
import type { FactoryBinding } from "hmd-system-connector/factory";
import { and, eq, isNull } from "drizzle-orm";
import { factoryMixBatches } from "@shared/schema";
import { connectorTransaction } from "./connectorTransaction";
import { exact, factoryAdmin, mutation, one } from "./moduleSupport";
import { journal, ledger, pair, postingDay } from "./modulePosting";
import { pressing } from "./moduleFactory";
import { finalizePressingBalesTx } from "../../routes/factory/bales/finalizePressingBalesTx";
import { baleCostFromMix, mixCostForPressing } from "../factory/bale-cost-basis/baleCostBasis";
import { adjustInventory } from "../../inventoryHelper";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { writeDaybookEntry } from "../factory/factoryDaybookWriter";
import {
  factoryStockJournalNumber,
  syncFactoryStockJournalTx,
} from "../accounting/perpetualInventory/factoryStockJournal";
import { factoryStockValuation } from "../accounting/perpetualInventory/factoryValuation";
import { STOCK_ACCOUNTS } from "../accounting/perpetualInventory/factoryStockJournalHelpers";
import { ledgerBalancesByCode } from "../accounting/perpetualInventory/linkedJournal";
type Finalize = { pressingBatchId: number; mixBatchId: number; locationId: number; date: string; baleIds: number[] };
const finalize = mutation("pressing_finalize", factoryAdmin, async (db, c, r: Finalize) => {
  const prepared = await preparePressing(db, c, r);
  if (!prepared) return null;
  const { effect, tx, mirrors } = prepared;
  const { pressingBatchId, mixBatchId, locationId, date, baleIds } = r;
  const { bales, remainingPending, mixAfterKg, batchAfter, journals } = effect;
  return {
    table: "factory_pressing_batches",
    effect,
    async save() {
      const result = await finalizePressingBalesTx(
        { pressingBatchId, companyId: c, mixBatchId, scannedBaleIds: baleIds, erpLocationId: locationId },
        tx,
        date
      );
      if (result.updatedBales.length !== bales.length || result.missingBales.length !== remainingPending)
        throw Error("Batch changed");
      await mirrorBales(db, c, r, tx, mirrors);
      await one(db, "select id from factory_mix_batches where company_id=$1 and id=$2 and total_weight_kg-used_kg=$3", [
        c,
        mixBatchId,
        mixAfterKg,
      ]);
      if ((await pressing(db, c, r)).status !== batchAfter) throw Error("Batch status changed");
      const entry = await writeDaybookEntry(tx, {
        companyId: c,
        txDate: date,
        txType: "BALE_FINALIZE",
        referenceId: pressingBatchId,
        description: "Finalized " + bales.length + " bales to location #" + locationId,
        amountCurrency: 0,
      });
      if (!entry?.id) throw Error("Missing daybook entry");
      const posted = await syncFactoryStockJournalTx(tx, c, date);
      if (!posted.voucherId || posted.unvalued || !new Decimal(posted.variance).isZero())
        throw Error("Unverified valuation");
      await journal(db, c, posted.voucherId, date, journals);
      return pressingBatchId;
    },
  };
});
export const pressingModules: FactoryBinding<unknown>[] = [finalize];

async function mirrorBales(
  db: PoolClient,
  c: number,
  r: Finalize,
  tx: ReturnType<typeof connectorTransaction>,
  mirrors: { rows: { id: number; item: number; quantity: string }[] }
) {
  const { locationId, mixBatchId } = r;
  const adapter = createDatabaseStockMovementAdapter();
  const totals = new Map<number, Decimal>();
  for (const { id, item, quantity } of mirrors.rows) {
    await adjustInventory(tx, locationId, item, 1, c, 0);
    await postStockMovementTx(
      tx,
      {
        companyId: c,
        stockItemId: item,
        kind: "receipt",
        quantity: "1",
        unitCost: "0",
        toLocationId: locationId,
        occurredAt: new Date().toISOString(),
        source: {
          sourceType: "factory-bale-finalize",
          sourceId: String(id),
          idempotencyKey: "factory-bale-finalize:" + id,
        },
        allowNegativeStock: false,
      },
      adapter
    );
    totals.set(item, (totals.get(item) ?? new Decimal(quantity)).plus(1));
    await one(
      db,
      `select b.id from factory_bales b join canonical_stock_movements m on m.company_id=b.company_id and m.source_id=b.id::text and m.source_type='factory-bale-finalize' where b.company_id=$1 and b.id=$2 and b.status='IN_STOCK' and b.mix_batch_id=$3 and b.erp_location_id=$4 and m.location_id=$4 and m.stock_item_id=$5 and m.quantity_delta=1 and m.unit_cost=0`,
      [c, id, mixBatchId, locationId, item]
    );
  }
  for (const [item, q] of totals)
    await one(
      db,
      "select id from inventory where company_id=$1 and location_id=$2 and stock_item_id=$3 and quantity=$4 and total_value=0",
      [c, locationId, item, q.toFixed()]
    );
}

async function pressingCost(
  tx: ReturnType<typeof connectorTransaction>,
  c: number,
  r: Finalize,
  bales: Awaited<ReturnType<typeof pressing>>["pendingBales"]
) {
  const { mixBatchId, date } = r;
  const [mix] = await tx
    .select()
    .from(factoryMixBatches)
    .where(
      and(
        eq(factoryMixBatches.companyId, c),
        eq(factoryMixBatches.id, mixBatchId),
        eq(factoryMixBatches.status, "OPEN"),
        isNull(factoryMixBatches.deletedAt)
      )
    )
    .for("update");
  if (!mix) return null;
  const rate = await mixCostForPressing(tx, c, date, mix);
  const mixBeforeKg = exact(new Decimal(mix.totalWeightKg).minus(mix.usedKg).toString(), 3),
    totalWeightKg = Decimal.sum(...bales.map((b) => b.weightKg)).toFixed(3);
  const mixAfterKg = new Decimal(mixBeforeKg).minus(totalWeightKg).toFixed(3);
  if (new Decimal(mixAfterKg).isNegative()) return null;
  const value = exact(
    Decimal.sum(...bales.map((b) => baleCostFromMix(b.weightKg, rate).totalCost.toString())).toString()
  );
  return { mixAfterKg, mixBeforeKg, totalWeightKg, value };
}

async function preparePressing(db: PoolClient, c: number, r: Finalize) {
  const { pressingBatchId, mixBatchId, locationId, date, baleIds } = r;
  const tx = connectorTransaction(db);
  if ((await postingDay(db, c)) !== date) return null;
  // The ERP journal is company-wide. Never replace an earlier run or
  // attribute an unrelated stock adjustment to the approved pressing batch.
  await db.query("select pg_advisory_xact_lock(hashtext('gl_factory_stock_journal'),$1)", [c]);
  const number = factoryStockJournalNumber(c, date);
  if (
    (
      await db.query("select id from vouchers where company_id=$1 and voucher_number=$2 and deleted_at is null", [
        c,
        number,
      ])
    ).rowCount
  )
    return null;
  const state = await pressing(db, c, r);
  const bales = state.pendingBales.filter((b) => baleIds.includes(b.baleId));
  if (!bales.length || bales.length !== baleIds.length) return null;
  const cost = await pressingCost(tx, c, r, bales);
  if (!cost) return null;
  const { mixAfterKg, mixBeforeKg, totalWeightKg, value } = cost;
  const mirrors = await db.query<{ id: number; item: number; quantity: string }>(
    `select b.id,t.id item,i.quantity from factory_bales b join factory_bale_products p on p.id=b.product_id and p.company_id=b.company_id and p.active and p.deleted_at is null
 join stock_items t on t.company_id=b.company_id and t.code=coalesce(nullif(p.article_code,''),p.code) and t.active and t.deleted_at is null and t.uom='BALE'
 join inventory i on i.company_id=b.company_id and i.location_id=$3 and i.stock_item_id=t.id and i.quantity>=0 and i.total_value=0 and i.average_rate=0
 join locations l on l.id=i.location_id and l.company_id=b.company_id and l.active and l.deleted_at is null
 join factory_pressing_confirmations f on f.company_id=b.company_id and f.bale_id=b.id and f.voided_at is null and f.reference_number=b.reference_number and f.weight_kg=b.weight_kg
 where b.company_id=$1 and b.id=any($2::int[]) and b.status='PENDING_PRESSING' and coalesce(b.total_cost,0)=0 order by b.id for update of b,i,f`,
    [c, baleIds, locationId]
  );
  if (new Set(mirrors.rows.map((x) => x.id)).size !== bales.length || mirrors.rows.length !== bales.length) return null;
  const valuation = await factoryStockValuation(tx, c);
  const held = await ledgerBalancesByCode(
    tx,
    c,
    STOCK_ACCOUNTS.map((a) => a.code),
    date
  );
  if (STOCK_ACCOUNTS.some((a) => !valuation[a.valuation].toDecimalPlaces(2).eq(held.get(a.code) ?? 0))) return null;
  const journals = pair(
    number,
    await ledger(db, c, "FACTORY_FINISHED_GOODS"),
    await ledger(db, c, "FACTORY_WIP"),
    value
  );
  const remainingPending = state.pendingBales.length - bales.length,
    batchAfter = remainingPending ? "PARTIALLY_FINALIZED" : "FINALIZED";
  const effect = {
    companyId: c,
    revision: state.revision,
    sourceKey: "pressing-finalize:" + c + ":" + pressingBatchId + ":" + state.revision,
    pressingBatchId,
    mixBatchId,
    locationId,
    date,
    bales,
    mixBeforeKg,
    mixAfterKg,
    totalWeightKg,
    remainingPending,
    batchAfter,
    currency: "USD",
    wipRelieved: value,
    finishedGoodsAdded: value,
    journals,
  };
  return { effect, tx, mirrors };
}
