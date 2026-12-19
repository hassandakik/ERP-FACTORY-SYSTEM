/**
 * Phase 5: factory finalized-trip -> existing ERP PO Import Excel contract.
 *
 * Exporting the PO file is NOT an ERP import or a supplier payable posting.
 * Frozen Factory sale prices are never silently reused as ERP purchase costs:
 * every grouped article needs an explicitly reviewed ERP purchase rate.
 */
import { createHash } from "node:crypto";
import { MoneyDecimal, sumMoney } from "../../../../lib/money";
import {
  refuse,
  cents,
  hasControlCharacter,
  normalizePoArticleCode,
  exactMoney,
  groupFrozenTripArticles,
  type PostedTripPoSource,
  type TripPoArticle,
} from "./loadingDispatchPoExportModelHelpers";
import { defined } from "@shared/defined";
export {
  TripPoExportError,
  normalizePoArticleCode,
  groupFrozenTripArticles,
  type FrozenTripPoBale,
  type FrozenTripPoCharge,
  type PostedTripPoSource,
  type TripPoArticle,
} from "./loadingDispatchPoExportModelHelpers";

export const TRIP_PO_HEADERS = [
  "PO_Number",
  "Container_Number",
  "Supplier_Code",
  "Item_Barcode",
  "Item_Name",
  "Quantity",
  "Rate",
  "Currency",
  "Freight",
  "Surcharge",
  "Fumigation",
  "Discount",
  "Document_Charges",
] as const;

export const TRIP_PO_CHARGE_KEYS = ["freight", "surcharge", "fumigation", "discount", "documentCharges"] as const;

export type PoChargeKey = (typeof TRIP_PO_CHARGE_KEYS)[number];
export type ErpPoCharges = Record<PoChargeKey, string>;

export interface TripPoExportChoice {
  supplierCode: string;
  rates: Array<{ articleCode: string; rate: string }>;
  charges: ErpPoCharges;
}
export type ErpPoImportRow = {
  PO_Number: string;
  Container_Number: string;
  Supplier_Code: string;
  Item_Barcode: string;
  Item_Name: string;
  Quantity: number;
  Rate: number;
  Currency: "USD";
  Freight: number;
  Surcharge: number;
  Fumigation: number;
  Discount: number;
  Document_Charges: number;
};
export interface TripPoExportResult {
  poNumber: string;
  containerNumber: string;
  supplierCode: string;
  sourceFingerprint: string;
  exportFingerprint: string;
  revision: number;
  articles: TripPoArticle[];
  rates: Array<{ articleCode: string; rate: string }>;
  charges: ErpPoCharges;
  frozenFactoryCustomerTotal: string;
  erpGoodsTotal: string;
  erpChargesTotal: string;
  erpSupplierInvoiceTotal: string;
  rows: ErpPoImportRow[];
}
function safeSupplierCode(value: unknown): string {
  const code = typeof value === "string" ? value.trim() : "";
  if (!code || code.length > 100 || /^[=+@-]/.test(code) || hasControlCharacter(code)) {
    refuse("PO_SUPPLIER_CODE_INVALID", "Enter a valid ERP supplier code before exporting", 400);
  }
  return code;
}
/** The same trip has one stable ERP container identity on every download. */
export function tripErpContainerNumber(companyId: number, orderId: number, dispatchId: number): string {
  return `FD-${companyId}-${orderId}-${dispatchId}`;
}
export function tripErpPoNumber(companyId: number, orderId: number, dispatchId: number): string {
  return `FDPO-${companyId}-${orderId}-${dispatchId}`;
}
export function suggestedErpPoCharges(source: PostedTripPoSource): {
  charges: ErpPoCharges;
  unmappedBillableCharges: Array<{ id: number; name: string; amount: string }>;
  internalExpenseTotal: string;
} {
  const value: ErpPoCharges = {
    freight: "0.00",
    surcharge: "0.00",
    fumigation: "0.00",
    discount: "0.00",
    documentCharges: "0.00",
  };
  const amounts = new Map<PoChargeKey, InstanceType<typeof MoneyDecimal>>();
  for (const key of TRIP_PO_CHARGE_KEYS) amounts.set(key, new MoneyDecimal(0));
  const unmappedBillableCharges: Array<{ id: number; name: string; amount: string }> = [];
  const seen = new Set<number>();
  const updateSeen = () => {
    for (const charge of source.charges) {
      if (seen.has(charge.id) || !Number.isSafeInteger(charge.id) || charge.id < 1 || charge.currency !== "USD") {
        refuse("PO_CHARGES_INVALID", "Frozen trip charges are not unique USD records");
      }
      seen.add(charge.id);
      const amount = exactMoney(charge.amount, "Factory charge amount");
      const key: PoChargeKey | null =
        charge.kind === "DISCOUNT"
          ? "discount"
          : charge.kind === "BILLABLE" && charge.erpChargeType
            ? charge.erpChargeType
            : null;
      const updateAmounts = () => {
        if (key) {
          if (!(TRIP_PO_CHARGE_KEYS as readonly string[]).includes(key)) {
            refuse("PO_CHARGE_UNSUPPORTED", "Unsupported ERP PO charge type on a finalized Factory trip");
          }
          amounts.set(key, defined(amounts.get(key), "PO charge total").plus(amount));
        } else if (charge.kind === "BILLABLE") {
          unmappedBillableCharges.push({ id: charge.id, name: charge.name, amount: amount.toFixed(2) });
        } else if (charge.kind !== "INTERNAL") {
          refuse("PO_CHARGE_UNSUPPORTED", "Unknown Factory charge classification");
        }
      };
      updateAmounts();
    }
  };
  updateSeen();
  for (const key of TRIP_PO_CHARGE_KEYS) value[key] = defined(amounts.get(key), "PO charge total").toFixed(2);
  const internalExpenseTotal = sumMoney(
    source.charges.filter((c) => c.kind === "INTERNAL").map((c) => c.amount)
  ).toFixed(2);
  const summedBillable = sumMoney(source.charges.filter((c) => c.kind === "BILLABLE").map((c) => c.amount));
  const summedDiscount = sumMoney(source.charges.filter((c) => c.kind === "DISCOUNT").map((c) => c.amount));
  const computedCustomerTotal = exactMoney(source.goodsSubtotal, "Factory goods")
    .plus(summedBillable)
    .minus(summedDiscount);
  if (
    !summedBillable.eq(exactMoney(source.billableChargesTotal, "Factory billable charges")) ||
    !summedDiscount.eq(exactMoney(source.discountTotal, "Factory discount")) ||
    !computedCustomerTotal.eq(exactMoney(source.customerTotal, "Factory customer total"))
  ) {
    refuse("PO_FINANCIAL_SOURCE_MISMATCH", "Frozen charges do not reconcile with the posted Factory customer total");
  }
  return { charges: value, unmappedBillableCharges, internalExpenseTotal };
}
/** The reviewed ERP rate of every article, keyed by normalized article code; each article needs exactly one. */
function reviewedRateMap(rates: TripPoExportChoice["rates"], articles: TripPoArticle[]): Map<string, string> {
  const rateMap = new Map<string, string>();
  for (const raw of rates) {
    if (!raw || typeof raw.articleCode !== "string") refuse("PO_RATE_INVALID", "Article purchase rate is invalid", 400);
    const article = normalizePoArticleCode(raw.articleCode);
    if (rateMap.has(article))
      refuse("PO_RATE_DUPLICATE", "ERP purchase rate supplied more than once for the same article", 400);
    rateMap.set(article, cents(raw.rate, "ERP rate for " + article, false));
  }
  for (const article of articles) {
    if (!rateMap.has(article.articleCode))
      refuse("PO_RATE_MISSING", "ERP rate missing for " + article.articleCode, 400);
  }
  return rateMap;
}

export function buildTripPoExport(source: PostedTripPoSource, choice: TripPoExportChoice): TripPoExportResult {
  const articles = groupFrozenTripArticles(source);
  // Always validate all signed charge values even when ERP imports have
  // separately chosen their own charge amounts.
  suggestedErpPoCharges(source);
  const supplierCode = safeSupplierCode(choice.supplierCode);
  if (!Array.isArray(choice.rates) || choice.rates.length !== articles.length) {
    refuse("PO_RATE_REVIEW_REQUIRED", "Enter and review a separate ERP purchase rate for every article", 400);
  }
  const rateMap = reviewedRateMap(choice.rates, articles);
  if (!choice.charges || typeof choice.charges !== "object" || Array.isArray(choice.charges)) {
    refuse("PO_CHARGES_REVIEW_REQUIRED", "Review the ERP supplier invoice charges", 400);
  }
  const rateOf = (articleCode: string) => defined(rateMap.get(articleCode), "ERP rate for " + articleCode);
  const charges = {} as ErpPoCharges;
  for (const key of TRIP_PO_CHARGE_KEYS) charges[key] = cents(choice.charges[key], "ERP " + key + " charge");
  const goods = sumMoney(articles.map((a) => new MoneyDecimal(rateOf(a.articleCode)).times(a.quantity)));
  const chargeTotal = new MoneyDecimal(charges.freight)
    .plus(charges.surcharge)
    .plus(charges.fumigation)
    .plus(charges.documentCharges)
    .minus(charges.discount);
  const payable = goods.plus(chargeTotal);
  if (payable.lte(0)) refuse("PO_SUPPLIER_TOTAL_INVALID", "ERP supplier total must be greater than zero", 400);

  const containerNumber = tripErpContainerNumber(source.companyId, source.orderId, source.dispatchId);
  const poNumber = tripErpPoNumber(source.companyId, source.orderId, source.dispatchId);
  const rows: ErpPoImportRow[] = articles.map((item, index) => ({
    PO_Number: poNumber,
    Container_Number: containerNumber,
    Supplier_Code: supplierCode,
    Item_Barcode: item.articleCode,
    Item_Name: item.itemName,
    Quantity: item.quantity,
    Rate: Number(rateOf(item.articleCode)),
    Currency: "USD",
    Freight: index === 0 ? Number(charges.freight) : 0,
    Surcharge: index === 0 ? Number(charges.surcharge) : 0,
    Fumigation: index === 0 ? Number(charges.fumigation) : 0,
    Discount: index === 0 ? Number(charges.discount) : 0,
    Document_Charges: index === 0 ? Number(charges.documentCharges) : 0,
  }));
  const rates = articles.map((a) => ({ articleCode: a.articleCode, rate: rateOf(a.articleCode) }));
  const fingerprintInput = {
    format: "ERP-PO-IMPORT-v1",
    version: 1,
    companyId: source.companyId,
    orderId: source.orderId,
    dispatchId: source.dispatchId,
    financialId: source.financialId,
    revision: source.revision,
    sourceFingerprint: source.sourceFingerprint,
    supplierCode,
    poNumber,
    containerNumber,
    rates,
    charges,
    goodsTotal: goods.toFixed(2),
    payable: payable.toFixed(2),
  };
  return {
    poNumber,
    containerNumber,
    supplierCode,
    sourceFingerprint: source.sourceFingerprint,
    exportFingerprint: createHash("sha256").update(JSON.stringify(fingerprintInput)).digest("hex"),
    revision: source.revision,
    articles,
    rates,
    charges,
    frozenFactoryCustomerTotal: source.customerTotal,
    erpGoodsTotal: goods.toFixed(2),
    erpChargesTotal: chargeTotal.toFixed(2),
    erpSupplierInvoiceTotal: payable.toFixed(2),
    rows,
  };
}
