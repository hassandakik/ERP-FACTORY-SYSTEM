import { salePayment } from "./businessSalePayment";
import { importCurrency } from "./businessSaleCurrency";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import Decimal from "decimal.js";
import { and, eq, isNull } from "drizzle-orm";
import { locations, stockItemCodeAliases, stockItems, ledgerAccounts, vouchers, salesItems } from "@shared/schema";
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
export const importSchema = closedObject(
  {
    locationId: id,
    cashAccountId: id,
    currency: { type: "string", maxLength: 3, enum: ["USD", "ZMW", "CFA", "CDF"] },
    exchangeRate: { type: "string", minLength: 1, maxLength: 24 },
    reference: { type: "string", minLength: 1, maxLength: 50 },
    saleDate: { type: "string", minLength: 10, maxLength: 10 },
    items: {
      type: "array",
      minItems: 1,
      maxItems: 500,
      items: closedObject(
        {
          barcode: { type: "string", minLength: 1, maxLength: 60 },
          quantity: { type: "integer", minimum: 1, maximum: 10000 },
          rate: { ...amount, maxLength: 15 },
          originalCurrencyRate: { type: "string", minLength: 1, maxLength: 24 },
        },
        ["barcode", "quantity", "rate"]
      ),
    },
  },
  ["locationId", "cashAccountId", "reference", "saleDate", "items"]
);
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
    !/^[A-Za-z0-9_-]+$/.test(reference)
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
type SaleImport = Awaited<ReturnType<typeof loadImportAccounts>>;
async function importCode({ tx, companyId }: SaleImport, barcode: string) {
  const item = { id: stockItems.id, code: stockItems.code };
  const direct = await tx
    .select(item)
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, barcode)))
    .for("share");
  if (direct.length === 1) return direct[0];
  if (direct.length) reject();
  const a = stockItemCodeAliases;
  const matches = await tx
    .select(item)
    .from(a)
    .innerJoin(stockItems, eq(a.stockItemId, stockItems.id))
    .where(and(eq(a.companyId, companyId), eq(stockItems.companyId, companyId), eq(a.aliasCode, barcode)))
    .for("share");
  if (matches.length !== 1) reject();
  return matches[0];
}
async function resolveImportInventory(state: SaleImport) {
  const cache = new Map<string, Awaited<ReturnType<typeof importCode>>>();
  const totals = new Map<number, number>();
  const rows = [];
  for (const item of state.items) {
    if (!/^\d{1,8}(\.\d{1,6})?$/.test(item.rate) || !new Decimal(item.rate).gt(0)) reject();
    const product = cache.get(item.barcode) ?? (await importCode(state, item.barcode));
    cache.set(item.barcode, product);
    totals.set(product.id, (totals.get(product.id) ?? 0) + item.quantity);
    rows.push({ ...item, barcode: product.code });
  }
  const inventory = [];
  for (const [id, quantity] of [...totals].sort(([a], [b]) => a - b)) {
    inventory.push([id, await available(state.db, state.companyId, state.locationId, id, String(quantity))]);
  }
  return { inventory, rows };
}
export async function importSalePlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const importAccountsState = await loadImportAccounts(db, u, companyId, input);
  const { tx, actor, saleDate, locationId, cashAccountId, reference, items, location, cash, salesRevenueAccount } =
    importAccountsState;
  const fx = await importCurrency(
    tx,
    companyId,
    saleDate,
    items,
    input as { currency?: string; exchangeRate?: string }
  );
  const { inventory, rows } = await resolveImportInventory(importAccountsState);
  const requestSourceId = "hmd-" + reference;
  const summary = {
    reference,
    saleDate,
    locationId,
    cashAccountId,
    items: rows,
    ...fx.lockedPosCurrency,
    total:
      fx.cfa?.usdTotal ??
      items.reduce((sum, i) => sum.plus(new Decimal(i.rate).mul(i.quantity)), new Decimal(0)).toFixed(2),
  };
  return {
    summary,
    revision: JSON.stringify([inventory, location, cash, salesRevenueAccount]),
    async apply() {
      const { createdVoucher: v } = await postPosImport(
        {
          companyId,
          items: rows,
          lockedPosCurrency: fx.lockedPosCurrency,
          nativeRate: fx.nativeRate,
          usdTimesRate: fx.usdTimesRate,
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

function saleCurrency(v: typeof vouchers.$inferSelect) {
  return (
    ["USD", "ZMW", "CDF", "CFA"].includes(v.currency ?? "") &&
    (v.currency === "USD" || new Decimal(v.exchangeRate ?? 0).gt(0))
  );
}
async function lockOriginalSale(db: PoolClient, u: string, companyId: number, input: Json) {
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
    !saleCurrency(v) ||
    v.optional ||
    !v.locationId ||
    v.voucherDate > (await companyBusinessDate(companyId, tx))
  )
    reject();
  return { db, companyId, tx, actor, voucherId, saleItemId, replacementStockItemId, price, v };
}
async function loadSaleLines({
  db,
  companyId,
  tx,
  voucherId,
  saleItemId,
  v,
  actor,
  replacementStockItemId,
  price,
}: Awaited<ReturnType<typeof lockOriginalSale>>) {
  await requireStandaloneJournal(db, voucherId);
  await openPeriodRevision(tx, companyId, v.voucherDate);
  if (v.effectiveDate && v.effectiveDate !== v.voucherDate) reject();
  if (!v.locationId) reject();
  const location = await locationFor(tx, companyId, v.locationId);
  const entries = await salePayment(tx, companyId, voucherId, v.totalAmount ?? "0");
  const lines = await tx
    .select()
    .from(salesItems)
    .where(eq(salesItems.voucherId, voucherId))
    .orderBy(salesItems.id)
    .for("update");
  const line = lines.find((l) => l.id === saleItemId);
  if (
    !line ||
    lines.some((l) => !l.stockItemId || !new Decimal(l.quantity).gt(0)) ||
    !lines.reduce((sum, l) => sum.plus(l.totalSales), new Decimal(0)).eq(v.totalAmount ?? 0)
  )
    reject();
  return {
    db,
    companyId,
    tx,
    actor,
    voucherId,
    saleItemId,
    replacementStockItemId,
    price,
    v,
    location,
    entries,
    line,
    lines,
  };
}

type SaleState = Awaited<ReturnType<typeof loadSaleLines>>;
async function inventoryRevision(state: SaleState) {
  const ids = new Set(state.lines.map((l) => l.stockItemId));
  if (state.replacementStockItemId) ids.add(state.replacementStockItemId);
  const rows = [];
  for (const id of [...ids].sort((a, b) => a - b)) {
    const quantity = id === state.replacementStockItemId ? state.line.quantity : "0";
    rows.push([id, await available(state.db, state.companyId, state.location.id, id, quantity)]);
  }
  return rows;
}
function saleRows({ lines, saleItemId, replacementStockItemId, line, price }: SaleState) {
  if (replacementStockItemId === line.stockItemId) reject();
  if (replacementStockItemId)
    return buildPosReplacementSaleItems(
      lines,
      new Map([[saleItemId, [{ saleItemId, replacementStockItemId, quantity: Number(line.quantity) }]]])
    ).items;
  if (!price || new Decimal(line.sellingPrice).eq(price)) reject();
  priceCheck(price);
  return buildPosReplacementSaleItems(lines, new Map()).items.map((l) =>
    l.id === saleItemId
      ? { id: line.id, stockItemId: line.stockItemId, quantity: line.quantity, sellingPrice: price }
      : l
  );
}

async function buildSaleCorrection(state: SaleState) {
  const { line, price, voucherId, saleItemId, location, replacementStockItemId, v } = state;
  const items = saleRows(state);
  const inventory = await inventoryRevision(state);
  const total = price ? new Decimal(price).mul(line.quantity).toFixed(2) : String(line.totalSales);
  const voucherTotal = new Decimal(v.totalAmount ?? 0).minus(line.totalSales).plus(total).toFixed(2);
  const summary = {
    voucherId,
    saleItemId,
    locationId: location.id,
    quantity: line.quantity,
    oldStockItemId: line.stockItemId,
    stockItemId: replacementStockItemId ?? line.stockItemId,
    previous: line.totalSales,
    total,
    voucherTotal,
    lineCount: state.lines.length,
    currency: v.currency,
    exchangeRate: v.exchangeRate,
    isCreditSale: !!v.isCreditSale,
    payment: state.entries.payment,
  };
  return { ...state, inventory, items, total, summary };
}
async function checkSale(state: Awaited<ReturnType<typeof buildSaleCorrection>>) {
  const { tx, companyId, voucherId, summary, lines, line } = state;
  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)));
  if (!voucher || !new Decimal(voucher.totalAmount ?? 0).eq(summary.voucherTotal)) reject();
  if (
    voucher.currency !== state.v.currency ||
    voucher.exchangeRate !== state.v.exchangeRate ||
    !!voucher.isCreditSale !== !!state.v.isCreditSale
  )
    reject();
  const saved = await salePayment(tx, companyId, voucherId, summary.voucherTotal);
  if (JSON.stringify([saved.payment, saved.revenue]) !== JSON.stringify([state.entries.payment, state.entries.revenue]))
    reject();
  const posted = await tx.select().from(salesItems).where(eq(salesItems.voucherId, voucherId));
  const key = (id: number, q: string, amount: string) =>
    JSON.stringify([id, new Decimal(q).toString(), new Decimal(amount).toString()]);
  const expected = lines.map((l) =>
    l.id === line.id
      ? key(summary.stockItemId, l.quantity, summary.total)
      : key(l.stockItemId, l.quantity, l.totalSales)
  );
  const actual = posted.map((l) => key(l.stockItemId, l.quantity, l.totalSales));
  if (JSON.stringify(expected.sort()) !== JSON.stringify(actual.sort())) reject();
}
export async function salePlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const cashSaleState = await lockOriginalSale(db, u, companyId, input);
  const saleLinesState = await loadSaleLines(cashSaleState);
  const saleCorrectionState = await buildSaleCorrection(saleLinesState);
  const { tx, actor, voucherId, v, location, entries, line, lines, inventory, items, total, summary } =
    saleCorrectionState;
  return {
    summary,
    revision: JSON.stringify([v, lines, entries, inventory]),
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
            isCreditSale: !!v.isCreditSale,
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
      await checkSale(saleCorrectionState);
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
