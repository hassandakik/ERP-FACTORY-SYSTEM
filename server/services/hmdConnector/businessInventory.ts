import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { and, eq, isNull } from "drizzle-orm";
import {
  containers,
  vouchers,
  stockTransferVouchers,
  stockTransferItems,
  supplierContainerLoadedItems,
} from "@shared/schema";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { openPeriodRevision } from "./accountingMutationSupport";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { finalizeOptionalStockTransferTx } from "../stock-transfer-lifecycle/stockTransferLifecycle";
import { buildAliasMap, resolveBarcode } from "../../routes/helpers/proformaBarcodeHelpers";
import { nameOrStockName } from "../../routes/container-loaded-items/loadedItemNames";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const text = (maxLength: number) => ({ type: "string", minLength: 1, maxLength }) as const;
export const transferSchema = closedObject({ transferId: id });
export const loadedSchema = closedObject({
  containerId: id,
  barcode: text(150),
  qty: id,
  weightPerBale: text(15),
  pricePerBale: text(15),
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function lockPendingTransfer(db: PoolClient, userId: string, companyId: number, input: Json) {
  if (isPhase9LanPrimary()) reject();
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { transferId } = input as { transferId: number };
  const [header] = await tx
    .select({ transfer: stockTransferVouchers, voucher: vouchers })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
    .where(and(eq(stockTransferVouchers.id, transferId), eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt)))
    .for("update");
  if (!header) reject();
  const { transfer: t, voucher: v } = header;
  const ineligibleTransfer = () =>
    !v.optional ||
    v.voucherType !== "Stock Transfer" ||
    voucherMutationBlockReason(v) ||
    t.inventoryApplied !== false ||
    t.chargeVoucherId ||
    t.chargePosting ||
    t.chargeLifecycle ||
    t.workflowOrigin !== "stock_transfer";
  if (ineligibleTransfer()) reject();
  return { db, companyId, tx, actor, transferId, header, t, v };
}
export async function transferPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const pendingTransferState = await lockPendingTransfer(db, userId, companyId, input);
  const { tx, actor, transferId, header, t, v } = pendingTransferState;
  await openPeriodRevision(tx, companyId, v.voucherDate);
  if (v.effectiveDate && v.effectiveDate !== v.voucherDate) await openPeriodRevision(tx, companyId, v.effectiveDate);
  const items = await tx
    .select()
    .from(stockTransferItems)
    .where(eq(stockTransferItems.transferId, transferId))
    .orderBy(stockTransferItems.id)
    .for("update");
  if (!items.length || items.length > 250) reject();
  const src = items.map((i) => i.sourceLocationId ?? t.sourceLocationId);
  if (src.some((x) => !x || x === t.destinationLocationId)) reject();
  const locations = [...new Set([...src, t.destinationLocationId])];
  if (
    (
      await db.query("select id from locations where company_id=$1 and id=any($2::int[]) for share", [
        companyId,
        locations,
      ])
    ).rowCount !== locations.length
  )
    reject();
  const ids = [...new Set(items.map((i) => i.stockItemId))];
  if (
    (
      await db.query(
        "select id from stock_items where company_id=$1 and id=any($2::int[]) and active and deleted_at is null for share",
        [companyId, ids]
      )
    ).rowCount !== ids.length
  )
    reject();
  const stock = (
    await db.query(
      "select * from inventory where company_id=$1 and location_id=any($2::int[]) and stock_item_id=any($3::int[]) order by id for update",
      [companyId, locations, ids]
    )
  ).rows;
  async function apply() {
    const result = await finalizeOptionalStockTransferTx(tx, companyId, v.id);
    if (result.transition !== "post" || !result.inventoryApplied || result.optional || result.transferId !== transferId)
      reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "stock_transfer_vouchers",
        recordId: transferId,
        recordIdentifier: v.voucherNumber,
        changes: { inventoryApplied: { old: false, new: true }, optional: { old: true, new: false } },
      },
      tx
    );
    return "transfer-approved-" + companyId + "-" + transferId;
  }
  return {
    summary: {
      voucher: v.voucherNumber,
      date: v.voucherDate,
      destination: t.destinationLocationId,
      items: items.map((i, index) => ({ source: src[index], item: i.stockItemId, quantity: i.quantity, rate: i.rate })),
    },
    revision: JSON.stringify([header, items, stock]),
    apply,
  };
}
export async function loadedPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { containerId, barcode, qty, pricePerBale, weightPerBale } = input as {
    containerId: number;
    barcode: string;
    qty: number;
    pricePerBale: string;
    weightPerBale: string;
  };
  if (!barcode.trim() || !/^\d{1,12}(\.\d{1,3})?$/.test(weightPerBale) || !/^\d{1,12}(\.\d{1,2})?$/.test(pricePerBale))
    reject();
  const [container] = await tx
    .select()
    .from(containers)
    .where(and(eq(containers.companyId, companyId), eq(containers.id, containerId), eq(containers.status, "OTW")))
    .for("update");
  if (!container) reject();
  const { map, names, conflicts } = await buildAliasMap(companyId, tx);
  if (conflicts.some((c) => c.aliasCode.toLowerCase() === barcode.trim().toLowerCase())) reject();
  const code = resolveBarcode(barcode.trim(), map);
  const items = await db.query(
    "select code from stock_items where company_id=$1 and lower(code)=lower($2) and active and deleted_at is null for share",
    [companyId, code]
  );
  if (items.rowCount !== 1) reject();
  const primary = String(items.rows[0].code);
  const itemName = nameOrStockName(null, primary, names);
  if (
    !itemName ||
    (
      await db.query(
        "select 1 from supplier_container_loaded_items where container_id=$1 and lower(barcode)=lower($2)",
        [containerId, primary]
      )
    ).rowCount
  )
    reject();
  async function apply() {
    const [item] = await tx
      .insert(supplierContainerLoadedItems)
      .values({ containerId, barcode: primary, itemName, qty, weightPerBale, pricePerBale, addedByHand: true })
      .returning();
    if (item.qty !== qty || item.barcode !== primary) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "create",
        tableName: "supplier_container_loaded_items",
        recordId: item.id,
        recordIdentifier: primary,
        changes: { containerId: { new: containerId }, qty: { new: qty } },
      },
      tx
    );
    return "loaded-item-" + companyId + "-" + item.id;
  }
  return {
    summary: { container: container.containerNumber, primary, itemName },
    revision: JSON.stringify(container),
    apply,
  };
}
