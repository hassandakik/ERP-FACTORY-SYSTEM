// Extracted from ./loadingDispatchPoExportModel.ts
import { MoneyDecimal, sumMoney } from "../../../../lib/money";

export interface FrozenTripPoBale {
  baleId: number;
  articleCode: string;
  productName: string;
  weightKg: string;
  lineTotal: string;
}

export interface FrozenTripPoCharge {
  id: number;
  name: string;
  kind: "BILLABLE" | "DISCOUNT" | "INTERNAL";
  amount: string;
  currency: string;
  erpChargeType: "freight" | "surcharge" | "fumigation" | "documentCharges" | null;
}

export interface PostedTripPoSource {
  companyId: number;
  orderId: number;
  dispatchId: number;
  financialId: number;
  revision: number;
  status: "POSTED" | "CONSOLIDATED";
  sourceFingerprint: string;
  currency: string;
  goodsSubtotal: string;
  billableChargesTotal: string;
  discountTotal: string;
  customerTotal: string;
  bales: FrozenTripPoBale[];
  charges: FrozenTripPoCharge[];
}

export interface TripPoArticle {
  articleCode: string;
  itemName: string;
  quantity: number;
  totalKg: string;
  factoryGoodsValue: string;
  distinctFactoryNames: string[];
}

export class TripPoExportError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 409
  ) {
    super(message);
    this.name = "TripPoExportError";
  }
}

export function refuse(code: string, message: string, status = 409): never {
  throw new TripPoExportError(code, message, status);
}

export const cents = (text: string, label: string, allowZero = true): string => {
  if (typeof text !== "string" || !/^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,2})?$/.test(text.trim())) {
    refuse("PO_AMOUNT_INVALID", `${label} needs a nonnegative USD amount with up to two decimals`, 400);
  }
  const amount = new MoneyDecimal(text.trim());
  if (!amount.isFinite() || amount.isNegative() || (!allowZero && amount.isZero())) {
    refuse("PO_AMOUNT_INVALID", `${label} must be ${allowZero ? "nonnegative" : "greater than zero"}`, 400);
  }
  return amount.toFixed(2);
};

function decimalKg(text: string): string {
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,3})?$/.test(String(text))) {
    refuse("PO_SOURCE_INVALID", "Frozen bale has invalid KG");
  }
  return new MoneyDecimal(text).toFixed(3);
}

/** True for ASCII control characters (U+0000–U+001F and U+007F). */
export function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** True when, after any leading whitespace or control characters, the text starts like a spreadsheet formula. */
function startsWithFormulaTrigger(value: string): boolean {
  let index = 0;
  while (index < value.length && (value.charCodeAt(index) <= 0x20 || /\s/.test(value[index]))) index += 1;
  return index < value.length && "=+@-".includes(value[index]);
}

export function normalizePoArticleCode(raw: string): string {
  const code = String(raw ?? "")
    .trim()
    .toUpperCase();
  if (!code || code.length > 50 || /^[=+@-]/.test(code) || hasControlCharacter(code)) {
    refuse("PO_ARTICLE_INVALID", "A frozen bale has an invalid or spreadsheet-unsafe article code");
  }
  return code;
}

export function exactMoney(value: string, name: string) {
  return new MoneyDecimal(cents(value, name));
}

function keepText(value: unknown): string {
  const text = String(value ?? "").trim();
  // Excel sheet-to-JSON returns the text verbatim. Never let a spreadsheet
  // formula-like name become an Excel formula when generating a workbook.
  if (!text) return "Unnamed Factory Article";
  const dangerous = startsWithFormulaTrigger(text) || /[\r\n\t]/.test(text);
  return dangerous ? "'" + text : text;
}

export function groupFrozenTripArticles(source: PostedTripPoSource): TripPoArticle[] {
  if (!source.bales.length) refuse("PO_NO_SIGNED_BALES", "There are no frozen financially posted bales for this truck");
  if (isInvalidSource(source)) {
    refuse("PO_SOURCE_INVALID", "Invalid signed Factory company/order/trip/revision identity");
  }
  if (
    !/^[0-9a-f]{64}$/.test(source.sourceFingerprint) ||
    !["POSTED", "CONSOLIDATED"].includes(source.status) ||
    source.currency !== "USD"
  ) {
    refuse("PO_SOURCE_INVALID", "This is not a posted USD Factory financial trip");
  }
  const group = new Map<
    string,
    {
      names: Set<string>;
      quantity: number;
      kg: InstanceType<typeof MoneyDecimal>;
      goods: InstanceType<typeof MoneyDecimal>;
    }
  >();
  const seen = new Set<number>();
  for (const bale of source.bales) {
    if (!Number.isSafeInteger(bale.baleId) || bale.baleId < 1 || seen.has(bale.baleId)) {
      refuse("PO_DUPLICATE_BALE", "Frozen trip contains a duplicate or invalid bale ID");
    }
    seen.add(bale.baleId);
    const articleCode = normalizePoArticleCode(bale.articleCode);
    const amount = exactMoney(bale.lineTotal, "Bale amount");
    const kg = new MoneyDecimal(decimalKg(bale.weightKg));
    const value = group.get(articleCode) ?? {
      names: new Set<string>(),
      quantity: 0,
      kg: new MoneyDecimal(0),
      goods: new MoneyDecimal(0),
    };
    value.quantity += 1;
    if (!Number.isSafeInteger(value.quantity))
      refuse("PO_QUANTITY_OVERFLOW", "Article quantity exceeds Excel's safe integer limit");
    value.kg = value.kg.plus(kg);
    value.goods = value.goods.plus(amount);
    value.names.add(keepText(bale.productName));
    group.set(articleCode, value);
  }
  const actualGoods = sumMoney(source.bales.map((b) => cents(b.lineTotal, "Bale value")));
  if (!actualGoods.eq(exactMoney(source.goodsSubtotal, "Factory signed goods subtotal"))) {
    refuse("PO_FINANCIAL_SOURCE_MISMATCH", "Frozen bale amounts do not match the posted Factory goods total");
  }
  return [...group.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([articleCode, data]) => ({
      articleCode,
      itemName: [...data.names].sort()[0],
      quantity: data.quantity,
      totalKg: data.kg.toFixed(3),
      factoryGoodsValue: data.goods.toFixed(2),
      distinctFactoryNames: [...data.names].sort(),
    }));
}

function isInvalidSource(source: PostedTripPoSource) {
  return (
    !Number.isSafeInteger(source.companyId) ||
    source.companyId < 1 ||
    !Number.isSafeInteger(source.orderId) ||
    source.orderId < 1 ||
    !Number.isSafeInteger(source.dispatchId) ||
    source.dispatchId < 1 ||
    !Number.isSafeInteger(source.financialId) ||
    source.financialId < 1 ||
    !Number.isSafeInteger(source.revision) ||
    source.revision < 1
  );
}
