import Decimal from "decimal.js";
import type { PoolClient } from "pg";
import type { FactoryBinding } from "hmd-system-connector/factory";
import type { RemainingBinding } from "hmd-system-connector/remaining";
import type { Actor, Json } from "hmd-system-connector/security";
import { connectorTransaction } from "./connectorTransaction";
import { admin, digest, exact, factoryAdmin, mutation, one } from "./moduleSupport";
import { journal, ledger, pair } from "./modulePosting";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { openPeriodRevision } from "./accountingMutationSupport";
import { bale } from "./moduleFactory";
import { stockCountSnapshot } from "./retailStockCountBindings";
import { confirmSchema } from "../../routes/factory/factoryPressingConfirmationRoutesReceipt";
import { lockPressingConfirmationTx } from "../../routes/factory/lockPressingConfirmationTx";
import { recordPressingConfirmationTx } from "../../routes/factory/recordPressingConfirmationTx";
import { finalizeRetailStockCountTx } from "../retail/retail-stock-count/retailStockCount";
import { RETAIL_INVENTORY_ADJUSTMENT_ACCOUNT } from "../retail/retailInventoryJournal";

type Scan = {
  reference: string;
  assignmentId: number;
  machineId: number;
  expectedRevision: string;
  scanEvidenceId: string;
};
type Count = {
  sessionId: number;
  locationId: number;
  expectedRevision: string;
  countEvidenceId: string;
  reason: string;
};
// Only the host can supply this port. It must lock an independently captured
// record and consume it on the caller's connection. There is no MCP issuer.
export interface PhysicalEvidence {
  lock(
    client: PoolClient,
    id: string
  ): Promise<
    | null
    | ({ companyId: number; employeeId: string; expiresAt: number; revision: string } & (
        | {
            kind: "scan";
            barcode: string;
            assignmentId: number;
            machineId: number;
            requestId: string;
            capturedAt: string;
          }
        | { kind: "attendance"; workerId: number; date: string }
        | { kind: "count"; sessionId: number; locationId: number; counterId: string }
      ))
  >;
  consume(client: PoolClient, id: string): Promise<boolean>;
}
export function physicalModules(source?: PhysicalEvidence) {
  const scan = scanBinding(source);
  async function countRecord(db: PoolClient, a: Actor, c: number, r: Count) {
    const e = await source?.lock(db, r.countEvidenceId);
    return e?.kind === "count" &&
      e.companyId === c &&
      e.employeeId === a.employeeId &&
      e.counterId !== a.employeeId &&
      e.counterId &&
      e.sessionId === r.sessionId &&
      e.locationId === r.locationId &&
      e.revision === r.expectedRevision &&
      e.expiresAt > Date.now()
      ? e
      : null;
  }
  const count: RemainingBinding<unknown> = {
    ...mutation("count_finalize", admin(["retail"]), async (db, c, r: Count, actor) => {
      const e = await countRecord(db, actor, c, r);
      if (!e) return null;
      const prepared = await prepareCount(db, c, r, actor, e);
      if (!prepared) return null;
      const { tx, net, day, journals, effect } = prepared;
      const { sessionId, locationId, countEvidenceId } = r;
      return {
        table: "retail_stock_count_sessions",
        effect,
        async save() {
          if (!(await source?.consume(db, countEvidenceId))) throw Error("Count evidence unavailable");
          const result = await finalizeRetailStockCountTx(tx, {
            companyId: c,
            sessionId,
            userId: actor.employeeId,
            confirmVariance: true,
            allowUncounted: false,
            notes: r.reason,
          });
          if (
            result.replayed ||
            result.status !== "finalized" ||
            result.movementCount !== effect.lines.filter((l) => l.movementDelta !== "0.000").length
          )
            throw Error("Count changed");
          for (const l of effect.lines)
            await one(
              db,
              "select id from retail_variant_inventory where company_id=$1 and location_id=$2 and variant_id=$3 and quantity=$4 and round(quantity*average_cost,2)=$5",
              [c, locationId, l.variantId, l.afterQuantity, l.afterValue]
            );
          const vouchers = await db.query<{ id: number }>(
            "select id from vouchers where company_id=$1 and voucher_number=$2 and deleted_at is null",
            [c, "RETAIL-STK-COUNT-" + sessionId]
          );
          if (vouchers.rowCount !== (net.isZero() ? 0 : 1)) throw Error("Unexpected adjustment");
          if (vouchers.rows[0]) await journal(db, c, vouchers.rows[0].id, day, journals);
          return sessionId;
        },
      };
    }),
    async verifyPhysicalCount(ctx, a, c, r: Json) {
      return !!(await countRecord(ctx as PoolClient, a, c, r as Count));
    },
  };
  return { scan, count };
}

function scanConfirmation(e: Extract<NonNullable<Awaited<ReturnType<PhysicalEvidence["lock"]>>>, { kind: "scan" }>) {
  const age = Date.now() - Date.parse(e.capturedAt);
  if (!(age >= 0 && age <= 120000)) return null;
  return confirmSchema.parse({
    barcode: e.barcode,
    assignmentId: e.assignmentId,
    machineId: e.machineId,
    requestId: e.requestId,
    deviceCapturedAt: e.capturedAt,
  });
}

function scanBinding(source?: PhysicalEvidence) {
  async function scanRecord(db: PoolClient, a: Actor, c: number, r: Scan) {
    const e = await source?.lock(db, r.scanEvidenceId);
    if (
      !e ||
      e.kind !== "scan" ||
      e.companyId !== c ||
      e.employeeId !== a.employeeId ||
      e.revision !== r.expectedRevision ||
      e.barcode !== r.reference ||
      e.machineId !== r.machineId ||
      e.assignmentId !== r.assignmentId ||
      !(e.expiresAt > Date.now())
    )
      return null;
    return scanConfirmation(e);
  }
  const scan: FactoryBinding<unknown> = {
    ...mutation("pressing_confirm", factoryAdmin, async (db, c, r: Scan, actor) => {
      const parsed = await scanRecord(db, actor, c, r);
      if (!parsed) return null;
      const tx = connectorTransaction(db);
      const locked = await lockPressingConfirmationTx(tx, c, actor.employeeId, parsed, r.reference);
      if (locked.done || locked.bale.status !== "PENDING_PRESSING") return null;
      const snapshot = await bale(db, c, r);
      const { reference, machineId, assignmentId, scanEvidenceId } = r;
      return {
        table: "factory_pressing_confirmations",
        effect: {
          companyId: c,
          revision: snapshot.revision,
          reference,
          machineId,
          assignmentId,
          scanEvidenceId,
          baleId: snapshot.baleId,
          operatorId: actor.employeeId,
          sourceKey: "pressing-scan:" + c + ":" + scanEvidenceId,
          status: "PRESSING_COMPLETED",
          inventoryFinalized: false,
        },
        async save() {
          if (!(await source?.consume(db, scanEvidenceId))) throw Error("Scan evidence unavailable");
          const result = await recordPressingConfirmationTx(locked, {
            parsed,
            tx,
            companyId: c,
            userId: actor.employeeId,
            reference,
          });
          if (
            result.done ||
            result.created.baleId !== snapshot.baleId ||
            result.created.userId !== actor.employeeId ||
            result.created.assignmentId !== assignmentId ||
            result.created.machineId !== machineId ||
            (await bale(db, c, r)).revision !== snapshot.revision
          )
            throw Error("Scan mismatch");
          return result.created.id;
        },
      };
    }),
    async verifyPhysicalScan(ctx, a, c, r) {
      return !!(await scanRecord(ctx as PoolClient, a, c, r as Scan));
    },
  };
  return scan;
}

async function planCountLines(
  db: PoolClient,
  c: number,
  r: Count,
  snapshot: Awaited<ReturnType<typeof stockCountSnapshot>>,
  e: { counterId: string }
) {
  const { sessionId, locationId } = r;
  const lines = [];
  const sourceKey = "stock-count:" + c + ":" + sessionId;
  let net = new Decimal(0),
    gross = new Decimal(0);
  for (const l of snapshot.lines) {
    const row = await one<{ quantity: string; average_cost: string }>(
      db,
      `select i.quantity,i.average_cost from retail_stock_count_lines l join retail_variant_inventory i on i.company_id=l.company_id and i.variant_id=l.variant_id and i.location_id=$3
 where l.company_id=$1 and l.session_id=$2 and l.id=$4 and l.counted_by=$5 and l.counted_at is not null and l.recount_required is not true and i.quantity=l.expected_quantity and i.sack_value_basis is null and i.average_cost>0 for update of l,i`,
      [c, sessionId, locationId, l.lineId, e.counterId]
    );
    const before = new Decimal(row.quantity),
      after = new Decimal(l.countedQuantity),
      delta = after.minus(before),
      value = delta.times(row.average_cost);
    gross = gross.plus(value.abs());
    net = net.plus(value);
    lines.push({
      ...l,
      liveBefore: exact(row.quantity, 3),
      afterQuantity: l.countedQuantity,
      beforeValue: exact(before.times(row.average_cost).toString()),
      afterValue: exact(after.times(row.average_cost).toString()),
      movementDelta: delta.toFixed(3),
    });
  }
  // ERP posts one net adjustment. Refuse offsetting variances the contract
  // cannot represent as a single journal.
  if (!net.abs().eq(gross)) return null;
  return { lines, net, gross, sourceKey };
}

async function prepareCount(db: PoolClient, c: number, r: Count, actor: Actor, e: { counterId: string }) {
  const { sessionId, locationId, countEvidenceId } = r;
  const tx = connectorTransaction(db);
  const { inventory } = await one<{ inventory: number }>(
    db,
    `select a.inventory_asset_ledger_account_id inventory from retail_stock_count_sessions s join retail_accounting_settings a on a.company_id=s.company_id and a.location_id=s.location_id join companies co on co.id=s.company_id and co.base_currency='USD'
 where s.company_id=$1 and s.id=$2 and s.location_id=$3 and s.status='review' and exists(select from retail_inventory_openings where company_id=$1)
 and exists(select from users u join user_company_roles m on m.user_id=u.id where m.company_id=$1 and u.id=$4 and u.active) for update of s,a`,
    [c, sessionId, locationId, e.counterId]
  );
  const snapshot = await stockCountSnapshot(db, actor, c, r);
  const day = await companyBusinessDate(c, tx),
    periodRevision = digest(await openPeriodRevision(tx, c, day));
  const variance = await ledger(db, c, RETAIL_INVENTORY_ADJUSTMENT_ACCOUNT);
  const amounts = await planCountLines(db, c, r, snapshot, e);
  if (!amounts) return null;
  const { lines, net, gross, sourceKey } = amounts;
  const journals = (
    net.isZero()
      ? []
      : pair(sourceKey, net.gt(0) ? inventory : variance, net.gt(0) ? variance : inventory, gross.toFixed(2))
  ).map((j) => ({ ...j, accountKind: "ledger" }));
  const effect = {
    companyId: c,
    revision: snapshot.revision,
    sessionId,
    locationId,
    countEvidenceId,
    sourceKey,
    before: "review",
    after: "finalized",
    lines,
    periodRevision,
    costVerified: true,
    ordinaryStock: true,
    inventoryAccountId: inventory,
    varianceAccountId: variance,
    journals,
  };
  return { tx, net, day, journals, effect };
}
