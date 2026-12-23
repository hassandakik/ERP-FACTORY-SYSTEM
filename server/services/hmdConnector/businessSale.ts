import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import Decimal from "decimal.js";
import { and, eq, isNull } from "drizzle-orm";
import { locations, stockItems, ledgerAccounts, vouchers, salesItems } from "@shared/schema";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { openPeriodRevision } from "./accountingMutationSupport";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { applyPosSaleUpdateTx } from "../pos/edit/updateSaleService";
import { buildPosReplacementSaleItems } from "../pos/itemReplacementPlan";
import { postPosImport } from "../pos/posImport/postPosImport";
import { logAudit } from "../../routes/helpers/_helpers";
import { requireStandaloneJournal } from "./businessJournalGuard";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const amount = { type: "string", minLength: 1, maxLength: 11 } as const;
export const priceSchema = closedObject({ voucherId: id, saleItemId: id, price: amount });
export const replaceSchema = closedObject({ voucherId: id, saleItemId: id, replacementStockItemId: id });
export const importSchema = closedObject({
  locationId: id,
  cashAccountId: id,
  reference: { type: "string", minLength: 1, maxLength: 50 },
  saleDate: { type: "string", minLength: 10, maxLength: 10 },
  items: {
    type: "array",
    minItems: 1,
    maxItems: 10,
    items: closedObject({
      barcode: { type: "string", minLength: 1, maxLength: 60 },
      quantity: { type: "integer", minimum: 1, maximum: 10000 },
      rate: amount,
    }),
  },
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
function priceCheck(p: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(p) || !new Decimal(p).gt(0)) reject();
}
async function locationFor(tx: ReturnType<typeof connectorTransaction>, companyId: number, id: number) {
  const [location] = await tx
    .select()
    .from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.id, id), isNull(locations.deletedAt)))
    .for("share");
  if (!location || !location.active) reject();
  return location;
}
async function available(db: PoolClient, c: number, l: number, s: number, q: string) {
  const row = (
    await db.query(
      "select i.quantity,i.average_rate,i.total_value,s.code,s.selling_price from inventory i join stock_items s on i.stock_item_id=s.id and s.company_id=i.company_id where i.company_id=$1 and i.location_id=$2 and s.id=$3 and s.active and s.deleted_at is null and i.quantity >=$4 for update",
      [c, l, s, q]
    )
  ).rows[0];
  if (!row) reject();
  return row;
}
async function loadImportAccounts(db: PoolClient, u: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, u);
  const { saleDate, locationId, cashAccountId, reference, items } = input as {
    saleDate: string;
    locationId: number;
    cashAccountId: number;
    reference: string;
    items: { barcode: string; quantity: number; rate: string }[];
  };
  if (
    !/^\d{4}-\d\d-\d\d$/.test(saleDate) ||
    !Number.isFinite(Date.parse(saleDate)) ||
    new Date(saleDate).toISOString().slice(0, 10) !== saleDate ||
    saleDate > (await companyBusinessDate(companyId, tx)) ||
    !/^[A-Za-z0-9_-]+$/.test(reference) ||
    new Set(items.map((i) => i.barcode)).size !== items.length
  )
    reject();
  await openPeriodRevision(tx, companyId, saleDate);
  const location = await locationFor(tx, companyId, locationId);
  const scope = and(
    eq(ledgerAccounts.companyId, companyId),
    isNull(ledgerAccounts.deletedAt),
    eq(ledgerAccounts.active, true),
    eq(ledgerAccounts.isHidden, false)
  );
  const [cash] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(scope, eq(ledgerAccounts.id, cashAccountId), eq(ledgerAccounts.accountType, "Asset")))
    .for("share");
  const [salesRevenueAccount] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(scope, eq(ledgerAccounts.code, "SALES_REV"), eq(ledgerAccounts.accountType, "Income")))
    .for("share");
  if (!cash || !salesRevenueAccount) reject();
  return {
    db,
    companyId,
    tx,
    actor,
    saleDate,
    locationId,
    cashAccountId,
    reference,
    items,
    location,
    cash,
    salesRevenueAccount,
  };
}
export async function importSalePlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const importAccountsState = await loadImportAccounts(db, u, companyId, input);
  const { tx, actor, saleDate, locationId, cashAccountId, reference, items, location, cash, salesRevenueAccount } =
    importAccountsState;
  const inventory = [];
  for (const item of items) {
    priceCheck(item.rate);
    const rows = await tx
      .select()
      .from(stockItems)
      .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, item.barcode)))
      .for("share");
    if (rows.length !== 1) reject();
    inventory.push(await available(db, companyId, locationId, rows[0].id, String(item.quantity)));
  }
  const requestSourceId = "hmd-" + reference;
  const summary = {
    reference,
    saleDate,
    locationId,
    cashAccountId,
    items,
    total: items.reduce((sum, i) => sum.plus(new Decimal(i.rate).mul(i.quantity)), new Decimal(0)).toFixed(2),
  };
  return {
    summary,
    revision: JSON.stringify([inventory, location, cash, salesRevenueAccount]),
    async apply() {
      const { createdVoucher: v } = await postPosImport(
        {
          companyId,
          items,
          lockedPosCurrency: { currency: "USD", exchangeRate: null },
          nativeRate: null,
          usdTimesRate: () => null,
          locationId,
          saleDate,
          cashAccountId,
          salesRevenueAccount,
          location,
        },
        { ...actor, requestSourceId, postingActor: { ...actor, reason: "Approved POS import" } },
        tx
      );
      if (!v || v.companyId !== companyId || !new Decimal(v.totalAmount ?? 0).eq(summary.total)) reject();
      return "sale-import-" + companyId + "-" + v.id;
    },
  };
}

async function lockCashSale(db: PoolClient, u: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, u);
  const { voucherId, saleItemId, replacementStockItemId, price } = input as {
    voucherId: number;
    saleItemId: number;
    replacementStockItemId?: number;
    price?: string;
  };
  const [v] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId), isNull(vouchers.deletedAt)))
    .for("update");
  if (
    !v ||
    v.voucherType !== "Sales" ||
    v.currency !== "USD" ||
    v.optional ||
    v.isCreditSale ||
    !v.locationId ||
    v.voucherDate > (await companyBusinessDate(companyId, tx))
  )
    reject();
  return { db, companyId, tx, actor, voucherId, saleItemId, replacementStockItemId, price, v };
}
async function loadSingleSaleLine({
  db,
  companyId,
  tx,
  voucherId,
  saleItemId,
  v,
  actor,
  replacementStockItemId,
  price,
}: Awaited<ReturnType<typeof lockCashSale>>) {
  await requireStandaloneJournal(db, voucherId);
  await openPeriodRevision(tx, companyId, v.voucherDate);
  if (v.effectiveDate && v.effectiveDate !== v.voucherDate) reject();
  if (!v.locationId) reject();
  const location = await locationFor(tx, companyId, v.locationId);
  const entries = (
    await db.query(
      "select e.* from voucher_entries e join ledger_accounts l on l.id=e.ledger_account_id and l.company_id=$2 and l.active and not l.is_hidden and l.deleted_at is null where e.voucher_id=$1 order by e.id for update",
      [voucherId, companyId]
    )
  ).rows;
  if (
    entries.length !== 2 ||
    (await db.query("select id from voucher_entries where voucher_id=$1", [voucherId])).rowCount !== 2
  )
    reject();
  const lines = await tx.select().from(salesItems).where(eq(salesItems.voucherId, voucherId)).for("update");
  const line = lines[0];
  const invalidSaleLine = () =>
    lines.length !== 1 ||
    line.id !== saleItemId ||
    !line.stockItemId ||
    !new Decimal(line.totalSales).eq(v.totalAmount ?? 0) ||
    !new Decimal(line.quantity).gt(0);
  if (invalidSaleLine()) reject();
  return { db, companyId, tx, actor, voucherId, saleItemId, replacementStockItemId, price, v, location, entries, line };
}
async function buildSaleCorrection({
  db,
  companyId,
  voucherId,
  saleItemId,
  replacementStockItemId,
  price,
  location,
  line,
  tx,
  actor,
  v,
  entries,
}: Awaited<ReturnType<typeof loadSingleSaleLine>>) {
  const before = await available(db, companyId, location.id, line.stockItemId, "0");
  const after = replacementStockItemId
    ? await available(db, companyId, location.id, replacementStockItemId, line.quantity)
    : null;
  if (replacementStockItemId === line.stockItemId) reject();
  if (!replacementStockItemId) {
    if (!price || new Decimal(line.sellingPrice).eq(price)) reject();
    priceCheck(price);
  }
  const items = replacementStockItemId
    ? buildPosReplacementSaleItems(
        [line],
        new Map([[saleItemId, [{ saleItemId, replacementStockItemId, quantity: Number(line.quantity) }]]])
      ).items
    : [{ id: line.id, stockItemId: line.stockItemId, quantity: line.quantity, sellingPrice: price }];
  const total = price ? new Decimal(price).mul(line.quantity).toFixed(2) : String(line.totalSales);
  const summary = {
    voucherId,
    saleItemId,
    locationId: location.id,
    quantity: line.quantity,
    oldStockItemId: line.stockItemId,
    stockItemId: replacementStockItemId ?? line.stockItemId,
    previous: line.totalSales,
    total,
  };
  return { db, companyId, tx, actor, voucherId, v, location, entries, line, before, after, items, total, summary };
}
export async function salePlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const cashSaleState = await lockCashSale(db, u, companyId, input);
  const singleSaleLineState = await loadSingleSaleLine(cashSaleState);
  const saleCorrectionState = await buildSaleCorrection(singleSaleLineState);
  const { tx, actor, voucherId, v, location, entries, line, before, after, items, total, summary } =
    saleCorrectionState;
  return {
    summary,
    revision: JSON.stringify([v, line, entries, before, after]),
    async apply() {
      const result = await applyPosSaleUpdateTx(
        tx,
        {
          voucherId,
          currentCompanyId: companyId,
          ...actor,
          userRole: "Admin",
          canSellNegativeStock: false,
          body: {
            description: v.description,
            items,
            paymentAccountType: undefined,
            paymentAccountId: undefined,
            isCreditSale: false,
            voucherDate: v.voucherDate,
            locationId: location.id,
          },
        },
        {
          isSpCompanyEdit: false,
          editSpPayableAccountId: null,
          editSpProfitAccountId: null,
          editSpCostClrAccountId: null,
          editSpDeductionClrAccountId: null,
        }
      );
      if (result.error) reject();
      const readback = await db.query(
        "select s.id from sales_items s join vouchers v on v.id=s.voucher_id where v.company_id=$1 and v.id=$2 and s.stock_item_id=$3 and s.total_sales=$4 and v.total_amount=$4",
        [companyId, voucherId, summary.stockItemId, total]
      );
      if (readback.rowCount !== 1) reject();
      await logAudit(
        {
          ...actor,
          companyId,
          action: "update",
          tableName: "vouchers",
          recordId: voucherId,
          recordIdentifier: String(v.voucherNumber),
          changes: {
            stockItemId: { old: line.stockItemId, new: summary.stockItemId },
            totalSales: { old: line.totalSales, new: total },
          },
        },
        tx
      );
      return "sale-edit-" + companyId + "-" + voucherId;
    },
  };
}
