import { allocatePoCharges } from "../../lib/poChargeAllocation";
import Decimal from "decimal.js";
import { and, eq, sql, inArray } from "drizzle-orm";
import { stockItems } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { addStockItemAliasTx, stockItemEditRecorder } from "../inventory/stockItemEditCapture";
import { valueZmwPurchaseAtLockedRate } from "../accounting/zambia/zambiaPurchaseCosting";
import { writeAuditEvent } from "../audit/auditService";
import type { PurchaseDocument, PurchaseRequest, ReadyPurchasePlan } from "hmd-system-connector/purchasing";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyRateValueSchema } from "@shared/companyRatePolicy";

export async function approvedRate(tx: DbTransaction, c: number, date: string, currency: string, rate?: string) {
  if (currency === "USD") return rate === undefined;
  if (!rate || !companyRateValueSchema.safeParse(rate).success || date > (await companyBusinessDate(c, tx)))
    return false;
  const result = await tx.execute<{
    rate: string;
  }>(sql`select r.rate from exchange_rates r join companies c on c.id=r.company_id
 where c.id=${c} and c.active and c.base_currency='USD' and c.display_currency=${currency}
 and r.from_currency='USD' and r.to_currency=${currency} and r.effective_date<=${date}::date
 order by r.effective_date desc limit 1 for share of r,c`);
  return !!result.rows[0] && new Decimal(result.rows[0].rate).eq(rate);
}
export function valuedPurchase(request: PurchaseRequest, doc: PurchaseDocument) {
  if (request.currency === "USD") return { document: doc, native: null };
  if (!request.exchangeRate) throw Error("Missing approved exchange rate");
  const native = valueZmwPurchaseAtLockedRate({
    date: request.importDate,
    historicalRate: request.exchangeRate,
    lines: doc.items,
    charges: doc.charges,
  });
  const {
    itemsTotal,
    grandTotal,
    chargesTotal,
    freight,
    surcharge,
    fumigation,
    documentCharges,
    discount,
    otherCharges,
  } = native;
  const items = doc.items.map((item, index) => ({
    ...item,
    rate: native.lines[index].rate,
    lineTotal: native.lines[index].lineTotal,
  }));
  return {
    native,
    document: {
      ...doc,
      items,
      itemsTotal,
      grandTotal,
      chargesTotal,
      charges: { freight, surcharge, fumigation, documentCharges, discount, otherCharges },
    },
  };
}
export function nativeOrder(request: PurchaseRequest, doc: PurchaseDocument, poNumber: string) {
  const { native: v } = valuedPurchase(request, doc);
  if (!v) return {};
  const lines = doc.items.filter((l) => l.poNumber === poNumber);
  const { historicalExchangeRate, historicalRateDate } = v;
  const numbers = [...new Set(doc.items.map((l) => l.poNumber))];
  const part = allocatePoCharges(
    numbers.map((n) => doc.items.filter((l) => l.poNumber === n).map((l) => l.lineTotal)),
    doc.charges,
    false
  )[numbers.indexOf(poNumber)];
  const nativeFreight = part.freight.toFixed(2),
    nativeSurcharge = part.surcharge.toFixed(2),
    nativeFumigation = part.fumigation.toFixed(2),
    nativeDocumentCharges = part.documentCharges.toFixed(2),
    nativeDiscount = part.discount.toFixed(2),
    nativeOtherCharges = part.otherCharges.toFixed(2);
  return {
    historicalExchangeRate,
    historicalRateDate,
    nativeLineCount: lines.length,
    nativeItemsTotal: lines.reduce((t, l) => t.plus(l.lineTotal), new Decimal(0)).toFixed(2),
    nativeFreight,
    nativeSurcharge,
    nativeFumigation,
    nativeDocumentCharges,
    nativeDiscount,
    nativeOtherCharges,
  };
}

export async function verifyNewCodes(
  database: DbTransaction,
  companyId: number,
  r: PurchaseRequest,
  doc: PurchaseDocument
) {
  const planned = [...(r.newItems ?? []), ...(r.newAliases ?? [])];
  if (!planned.length) return [];
  if (stockItemEditRecorder("purchase-import").active) return false;
  const codes = plannedCodes(planned, doc);
  if (!codes) return false;
  const ids = [...new Set(r.newAliases?.map((a) => a.stockItemId))];
  const identities = [];
  if (ids.length) {
    const targets = await database
      .select()
      .from(stockItems)
      .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, ids)))
      .for("share");
    identities.push(...targets.map(({ id, code, name, uom }) => ({ id, code, name, uom })).sort((a, b) => a.id - b.id));
    if (targets.length !== ids.length || targets.some((t) => !t.active || t.deletedAt)) return false;
  }
  const existing =
    await database.execute(sql`select 1 from stock_items where company_id=${companyId} and lower(trim(code)) in ${codes}
 union all select 1 from stock_item_code_aliases where company_id=${companyId} and lower(trim(alias_code)) in ${codes} limit 1`);
  return existing.rows.length ? false : identities;
}
export async function persistMappings(
  tx: DbTransaction,
  c: number,
  userId: string,
  { r, doc, fresh }: { r: PurchaseRequest; doc: PurchaseDocument; fresh: ReadyPurchasePlan }
) {
  const mappings = [];
  for (const m of fresh.mappings) {
    if (m.match !== "create" && m.match !== "add_alias") {
      mappings.push(m);
      continue;
    }
    const line = doc.items.find((i) => i.row === m.row);
    if (!line) throw Error("Missing approved row");
    let id = m.stockItemId;
    if (m.match === "create") {
      const spec = r.newItems?.find((i) => i.row === m.row);
      if (!spec) throw Error("Missing article approval");
      const [item] = await tx
        .insert(stockItems)
        .values({ companyId: c, code: line.barcode, name: line.itemName, uom: spec.uom })
        .returning();
      id = item.id;
    } else if (!(await addStockItemAliasTx(tx, null, { companyId: c, stockItemId: id, aliasCode: line.barcode })))
      throw Error("Alias conflict");
    await writeAuditEvent(
      {
        companyId: c,
        userId,
        username: userId,
        action: mappingAction(m.match),
        tableName: "stock_items",
        recordId: id,
        recordIdentifier: line.barcode,
        reason: "Approved purchase mapping",
        metadata: { row: m.row, operation: m.match, effectRevision: fresh.effectRevision },
      },
      tx
    );
    mappings.push({ ...m, stockItemId: id });
  }
  return { ...fresh, mappings };
}

function plannedCodes(planned: { row: number }[], doc: PurchaseDocument) {
  const codes: string[] = [];
  for (const x of planned) {
    const line = doc.items.find((l) => l.row === x.row);
    if (!line || line.barcode.length > 50 || !line.itemName.trim() || new Decimal(line.quantity).lte(0)) return false;
    codes.push(line.barcode.toLowerCase());
  }

  return codes;
}
function mappingAction(match: "create" | "add_alias") {
  return match === "create" ? ("create" as const) : ("update" as const);
}
