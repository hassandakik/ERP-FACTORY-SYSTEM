// Pure: checks a POS sale and builds the request body the save sends. Every
// refusal carries the message the cashier sees; nothing is sent for those.
import type { AuthMe } from "@shared/apiTypes";
import { posText } from "@/i18n/catalog/pos";
import type { Location, PosEditVoucher, PosSalePayload, PosShift, SaleRow } from "../pos-components/posTypes";

export interface PosSaleInput {
  rows: SaleRow[];
  isCreditSale: boolean;
  paymentAccountType: string;
  paymentAccountId: string | null;
  selectedCustomerId: string;
  notes: string;
  saleDate: string;
  /** The grid's currency and the rate that converts it to USD. */
  activeCurrency: string;
  exchangeRate: number | null;
  activeLocation: Location | null;
  editVoucherId?: string;
  editVoucher?: PosEditVoucher | null;
  posUser?: AuthMe | null;
  currentShift?: PosShift | null;
  /** Request identity of a new sale (ignored for an edit). */
  clientSaleId: string;
  isSpCompany?: boolean;
  goldenCoast?: { phase6: boolean; loading: boolean; readinessBlocked: boolean; blockers?: readonly string[] };
}

export type PosSaleCheck =
  { ok: true; payload: PosSalePayload } | { ok: false; title: string; description: string; invalidRow?: number };

const refuse = (title: string, description: string, invalidRow?: number): PosSaleCheck => ({
  ok: false,
  title,
  description,
  invalidRow,
});

export function preparePosSale(input: PosSaleInput): PosSaleCheck {
  const editingAsPos = Boolean(input.posUser && input.editVoucherId);
  const notReady = checkSaleReady(input, editingAsPos);
  if (notReady) return notReady;
  const pricing = salePricing(input);
  if ((pricing.saleCurrency !== "USD" || input.activeCurrency !== "USD") && !isUsableRate(input.exchangeRate)) {
    return refuse(missing(), posText("pos.usePosCheckout.pleaseEnterAnExchangeRateFor"));
  }
  const lines = checkLines(input.rows, pricing);
  if (!Array.isArray(lines)) return lines;
  const payload = buildPayload(input, editingAsPos, pricing, lines);
  if (payload.items.some((item) => !Number.isFinite(Number(item.rate)) || Number(item.rate) <= 0)) {
    return refuse(
      posText("pos.usePosCheckout.invalidForeignCurrencyPrice"),
      posText("pos.usePosCheckout.checkTheExchangeRateAndItem")
    );
  }
  return { ok: true, payload: payload as PosSalePayload };
}

const missing = () => posText("pos.usePosCheckout.missingInformation");
const isUsableRate = (rate: number | null) => Boolean(rate && Number.isFinite(rate) && rate > 0);

/** A supplier-partner POS must finish loading and pass Golden Coast readiness before it can sell. */
function checkGoldenCoastReady({ isSpCompany, goldenCoast }: PosSaleInput): PosSaleCheck | null {
  if (isSpCompany && goldenCoast?.loading) {
    return refuse(
      posText("pos.usePosCheckout.posIsStillLoading"),
      posText("pos.usePosCheckout.pleaseWaitWhileTheActiveSupplier")
    );
  }
  if (isSpCompany && goldenCoast?.phase6 && goldenCoast.readinessBlocked) {
    return refuse(
      posText("pos.usePosCheckout.goldenCoastPosUnavailable"),
      goldenCoast.blockers?.[0] || "Resolve the Golden Coast accounting setup issue before sales can be posted."
    );
  }
  return null;
}

/** Location, Golden Coast readiness and settlement: what must be chosen before the lines are looked at. */
function checkSaleReady(input: PosSaleInput, editingAsPos: boolean): PosSaleCheck | null {
  const { activeLocation, editVoucherId, editVoucher } = input;
  if (editingAsPos && (!editVoucher || !activeLocation || activeLocation.id !== editVoucher.locationId)) {
    return refuse(
      posText("pos.usePosCheckout.saleNotReady"),
      posText("pos.usePosCheckout.theOriginalReceiptAndItsAssigned")
    );
  }
  if (!activeLocation && !editVoucherId) return refuse(missing(), posText("pos.usePosCheckout.pleaseSelectALocation"));
  const goldenCoastRefusal = checkGoldenCoastReady(input);
  if (goldenCoastRefusal) return goldenCoastRefusal;
  if (!editingAsPos && !input.isCreditSale && !input.paymentAccountId) {
    return refuse(missing(), posText("pos.usePosCheckout.pleaseSelectAPaymentAccount"));
  }
  if (!editingAsPos && input.isCreditSale && !input.selectedCustomerId) {
    return refuse(missing(), posText("pos.usePosCheckout.pleaseSelectACustomerForCredit"));
  }
  return null;
}

interface SalePricing {
  saleCurrency: string;
  /** A line's unit price in the sale's currency. */
  salePrice: (row: SaleRow) => number;
}

function salePricing(input: PosSaleInput): SalePricing {
  const { editVoucherId, editVoucher, activeCurrency, exchangeRate } = input;
  // An edited Kwacha or CFA sale stays in its own currency at its locked rate,
  // even while the grid shows it in USD; its local prices then follow from the USD ones.
  const editedCurrency = editVoucherId && editVoucher?.currency;
  const saleCurrency =
    editedCurrency === "USD" || editedCurrency === "ZMW" || editedCurrency === "CFA" ? editedCurrency : activeCurrency;
  const salePrice = (row: SaleRow) =>
    saleCurrency === "USD"
      ? row.rateUSD
      : saleCurrency === activeCurrency
        ? row.rate
        : Number((row.rateUSD * (exchangeRate ?? NaN)).toFixed(2));
  return { saleCurrency, salePrice };
}

/** The lines to sell, or why the grid cannot be sold as it is. */
function checkLines(rows: SaleRow[], { saleCurrency, salePrice }: SalePricing): SaleRow[] | PosSaleCheck {
  const invalidRow = rows.find((r) => r.itemName?.trim() && !r.stockItemId);
  if (invalidRow) {
    return refuse(
      posText("pos.usePosCheckout.invalidItem"),
      posText("pos.usePosCheckout.isNotValidPleaseSelectAn", { itemName: String(invalidRow.itemName) }),
      rows.indexOf(invalidRow)
    );
  }
  const validItems = rows.filter((r) => r.stockItemId && r.quantity > 0 && r.rate > 0);
  if (validItems.length === 0) return refuse(missing(), posText("pos.usePosCheckout.pleaseAddAtLeastOneItem"));
  const isWholeNgwee = (price: number) =>
    Number.isFinite(price) && price > 0 && Math.abs(price * 100 - Math.round(price * 100)) <= 0.000001;
  if (saleCurrency === "ZMW" && validItems.some((row) => !isWholeNgwee(salePrice(row)))) {
    return refuse(
      posText("pos.usePosCheckout.invalidKwachaPrice"),
      posText("pos.usePosCheckout.enterAPositiveUnitPriceTo")
    );
  }
  return validItems;
}

function buildPayload(input: PosSaleInput, editingAsPos: boolean, pricing: SalePricing, validItems: SaleRow[]) {
  const { isCreditSale, editVoucherId, exchangeRate } = input;
  const { saleCurrency, salePrice } = pricing;
  return {
    locationId: input.activeLocation?.id || input.editVoucher?.locationId,
    shiftId: input.posUser && input.currentShift ? input.currentShift.id : undefined,
    clientSaleId: !editVoucherId ? input.clientSaleId : undefined,
    paymentAccountType: editingAsPos ? undefined : isCreditSale ? "credit" : input.paymentAccountType,
    paymentAccountId: editingAsPos
      ? undefined
      : isCreditSale
        ? parseInt(input.selectedCustomerId)
        : parseInt(input.paymentAccountId ?? ""),
    isCreditSale,
    notes: input.notes,
    voucherDate: input.saleDate,
    currency: saleCurrency,
    exchangeRate: saleCurrency !== "USD" && exchangeRate ? exchangeRate.toString() : undefined,
    items: validItems.map((row) => {
      const rateInUSD = saleCurrency !== "USD" && exchangeRate ? salePrice(row) / exchangeRate : row.rateUSD;
      return {
        stockItemId: row.stockItemId,
        salesItemId: row.salesItemId,
        quantity: row.quantity.toString(),
        rate: rateInUSD.toFixed(6),
        // USD is the inventory/ledger basis. Preserve the *typed* Kwacha
        // unit price separately so the server can verify the round-trip
        // against the rate locked for this exact sale date.
        originalCurrencyRate: saleCurrency === "USD" ? undefined : salePrice(row).toFixed(2),
        stockItemName: row.itemName,
        stockItemCode: row.stockItemCode,
        configuredPrice: row.configuredPrice,
      };
    }),
  };
}
