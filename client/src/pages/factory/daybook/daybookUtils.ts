/**
 * Pure helpers for the Factory Daybook page.
 *
 * Every function here is a pure transform of daybook rows or a static lookup
 * table - no React, no hooks, no I/O - which is what makes them safe to move
 * and cheap to unit test.
 */
import { labelSet } from "@/i18n/labelSet";
import type { DaybookEntry, BaleMeta, DisplayEntry } from "./types";
import { formatFactoryBaleRemovalDescription } from "@shared/factoryBaleRemovalDescription";
import { tonePillClass, voucherTypeTone, type ColorTone } from "@/lib/statusColors";
import { factoryBooksText, type FactoryBooksMessageKey } from "@/i18n/catalog/factory-books";

/**
 * Overlay small live loading totals onto already-loaded daybook rows.
 * Retains untouched rows by reference, and never changes non-USD or unrelated
 * transactions. The amounts come from customer_orders, not client pricing.
 */
export function withLiveLoadingAmounts(entries: DaybookEntry[], amounts?: Record<string, string>): DaybookEntry[] {
  if (!amounts) return entries;
  return entries.map((entry) => {
    if (entry.txType !== "LOADING_CREATED" || entry.referenceId == null || entry.currencyCode !== "USD") {
      return entry;
    }
    const amount = amounts[String(entry.referenceId)];
    if (amount == null || (amount === entry.amountCurrency && amount === entry.amountUsd)) return entry;
    return { ...entry, amountCurrency: amount, amountUsd: amount };
  });
}

export function parseBalesMeta(entry: DaybookEntry): BaleMeta[] {
  if (!entry.metaJson) return [];
  try {
    const parsed = JSON.parse(entry.metaJson);
    return Array.isArray(parsed.bales) ? parsed.bales : [];
  } catch {
    return [];
  }
}

// Merge multiple BALE_STOCK_ENTRY records (e.g. several batches in one day)
// into a single synthetic entry so the detail popup shows ALL bales together.
export function mergeBaleEntries(entries: DaybookEntry[]): DaybookEntry {
  if (entries.length === 1) return entries[0];
  const allBales = entries.flatMap((e) => parseBalesMeta(e));
  const totalCurrency = entries.reduce((s, e) => s + parseFloat(e.amountCurrency || "0"), 0);
  const totalUsd = entries.reduce((s, e) => s + parseFloat(e.amountUsd || "0"), 0);
  const base = entries[0];
  const productNames = [
    ...new Set(allBales.map((b) => b.productName || b.ref || factoryBooksText("factory-books.unknown"))),
  ];
  return {
    ...base,
    amountCurrency: totalCurrency.toFixed(2),
    amountUsd: totalUsd.toFixed(2),
    metaJson: JSON.stringify({ bales: allBales }),
    description: factoryBooksText("factory-books.bales3", {
      count: String(allBales.length),
      productNames: String(productNames.join(" | ")),
    }),
  };
}

// Expand multi-bale BALE_STOCK_ENTRY rows into one virtual row per bale so
// each bale gets its own named row (like single-bale entries already do).
// Live rows carry the exact catalogue price per bale. Only legacy snapshots
// without price metadata fall back to an equal allocation.
export function expandBaleEntries(entries: DaybookEntry[]): DisplayEntry[] {
  const out: DisplayEntry[] = [];
  for (const e of entries) {
    if (e.txType === "BALE_STOCK_ENTRY") {
      const bales = parseBalesMeta(e);
      if (bales.length > 1) {
        const totalAmt = parseFloat(e.amountCurrency || "0");
        const totalUsd = parseFloat(e.amountUsd || "0");
        bales.forEach((bale, i) => {
          const price = bale.productionPrice == null ? NaN : Number(bale.productionPrice);
          out.push({
            ...e,
            metaJson: JSON.stringify({ bales: [bale] }),
            amountCurrency: (Number.isFinite(price) ? price : totalAmt / bales.length).toFixed(2),
            amountUsd: (Number.isFinite(price) && e.currencyCode === "USD" ? price : totalUsd / bales.length).toFixed(
              2
            ),
            _vKey: `${e.id}_b${i}`,
            _source: e,
          } as DisplayEntry);
        });
        continue;
      }
    }
    out.push({ ...e, _vKey: String(e.id), _source: e } as DisplayEntry);
  }
  return out;
}

export function formatDaybookDescription(entry: DaybookEntry): string {
  if (entry.txType === "BALE_REMOVAL" && entry.metaJson) {
    try {
      const meta = JSON.parse(entry.metaJson);
      const references = parseBalesMeta(entry)
        .map((bale) => bale.ref)
        .filter((ref): ref is string => typeof ref === "string" && !!ref.trim());
      // Older rows already contain these details in metadata; display them
      // consistently without rewriting financial/audit history in the DB.
      if (references.length && typeof meta.actorName === "string" && meta.actorName.trim()) {
        return formatFactoryBaleRemovalDescription({
          references,
          username: meta.actorName,
          reason: typeof meta.reason === "string" ? meta.reason : "",
        });
      }
    } catch {
      // Legacy/malformed metadata: retain the original stored description.
    }
  }
  if (entry.txType === "BALE_STOCK_ENTRY") {
    const bales = parseBalesMeta(entry);
    if (bales.length === 1) return bales[0].productName || bales[0].ref || factoryBooksText("factory-books.unknown");
    if (bales.length > 1) return factoryBooksText("factory-books.bales", { count: bales.length });
    return entry.description
      .replace(/^Stock entry:\s*/i, "")
      .replace(/\d+ bales? - /i, "")
      .replace(/\s*[–-]\s*REF\w+/g, "")
      .replace(/,\s*REF\w+/g, "")
      .trim();
  }
  return entry.description;
}

export const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  AUD: "A$",
  LBP: "LL",
  LKR: "₨",
};
export function currencySymbol(code: string): string {
  return CURRENCY_SYMBOLS[code] || code + " ";
}

export const TX_TYPE_LABELS: Record<string, string> = labelSet(
  {
    LOADING_CREATED: "factory-books.loadingStarted2",
    CONTAINER_IMPORT: "factory-books.containerImport",
    OFFLOAD_RAW_STOCK: "factory-books.offloadRawStock",
    COMMISSION: "factory-books.commission",
    DUTY: "factory-books.duty",
    BALE_PRESSING: "factory-books.balePressing",
    BALE_FINALIZE: "factory-books.baleFinalize",
    BALE_STOCK_ENTRY: "factory-books.baleStockEntry",
    BALE_REMOVAL: "factory-books.baleRemoval",
    BALE_TRANSFER: "factory-books.baleTransfer",
    BALE_IMPORT: "factory-books.baleImport",
    BALE_REIMPORT: "factory-books.baleReimport",
    OPENING_BALANCE_RAW: "factory-books.openingBalance",
    MIX_BATCH_CREATED: "factory-books.mixBatchCreated",
    ORDER_VERIFIED: "factory-books.orderVerified",
    INVOICE: "factory-books.invoice",
    PAYMENT: "factory-books.payment",
    RECEIPT: "factory-books.receipt",
    JOURNAL: "factory-books.journal",
    DOC_UPLOAD: "factory-books.docUpload",
    DOC_DELETE: "factory-books.docDelete",
    FREIGHT_ADD: "factory-books.freightAdd",
    FREIGHT_DELETE: "factory-books.freightDelete",
    FREIGHT_PAYMENT: "factory-books.freightPayment",
    FREIGHT_PAYMENT_DELETE: "factory-books.freightPmtDelete",
    WORKER_CREATED: "factory-books.workerCreated",
    WORKER_EDITED: "factory-books.workerEdited",
    WORKER_IMPORT: "factory-books.workerImport",
    CONTRACT_ENDED: "factory-books.contractEnded",
    CONTRACT_SETTLED: "factory-books.contractSettled",
    WORKER_PHOTO_UPLOADED: "factory-books.workerPhoto",
    PAYROLL_GENERATED: "factory-books.payrollGenerated",
    PAYROLL_PAYMENT: "factory-books.payrollPayment",
    PAYROLL_STATUS_CHANGE: "factory-books.payrollStatus",
    BALE_SALE: "factory-books.posSale",
    POS_EXPENSE: "factory-books.posDeduction",
    SUPPLIER_PAYMENT: "factory-books.supplierPayment",
    SUPPLIER_PAYMENT_DELETE: "factory-books.supplierPmtDeleted",
    ORDER_CANCELLED: "factory-books.orderCancelled",
    REPORT_GENERATED: "factory-books.reportGenerated",
    PAYMENT_VOIDED: "factory-books.paymentVoided",
    RECEIPT_VOIDED: "factory-books.receiptVoided",
    JOURNAL_VOIDED: "factory-books.journalVoided",
  } satisfies Record<string, FactoryBooksMessageKey>,
  factoryBooksText
);

export function formatTxType(type: string): string {
  if (TX_TYPE_LABELS[type]) return TX_TYPE_LABELS[type];
  return type
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// Factory activity types that are not voucher types keep their own hue; the
// voucher types (payment, receipt, journal, invoice) use the shared map.
const FACTORY_TX_TONE: Record<string, ColorTone> = {
  PAYMENT: "red",
  SUPPLIER_PAYMENT: "red",
  FREIGHT_PAYMENT: "red",
  PAYROLL_PAYMENT: "red",
  CONTAINER_IMPORT: "violet",
  COMMISSION: "teal",
  DUTY: "teal",
  BALE_PRESSING: "yellow",
  BALE_FINALIZE: "yellow",
  BALE_STOCK_ENTRY: "emerald",
  BALE_IMPORT: "emerald",
  BALE_REIMPORT: "emerald",
  OPENING_BALANCE_RAW: "emerald",
  BALE_SALE: "green",
  POS_EXPENSE: "red",
  BALE_REMOVAL: "rose",
  BALE_TRANSFER: "rose",
  OFFLOAD_RAW_STOCK: "purple",
  FREIGHT_ADD: "orange",
  LOADING_CREATED: "sky",
  ORDER_VERIFIED: "cyan",
  PAYROLL_GENERATED: "indigo",
  WORKER_CREATED: "indigo",
  WORKER_EDITED: "indigo",
  WORKER_IMPORT: "indigo",
  CONTRACT_ENDED: "indigo",
  CONTRACT_SETTLED: "indigo",
};

export function getFactoryTxTypeBadge(type: string): {
  variant: "default" | "secondary" | "destructive" | "outline";
  className?: string;
} {
  const tone = voucherTypeTone(type) ?? FACTORY_TX_TONE[type];
  return tone ? { variant: "outline", className: tonePillClass(tone) } : { variant: "outline" };
}

export const VOUCHER_TX_TYPES: Record<string, string> = {
  PAYMENT: "payment",
  RECEIPT: "receipt",
  JOURNAL: "journal",
  INVOICE: "receipt",
  FREIGHT_PAYMENT: "payment",
  BALE_SALE: "factory_pos",
  POS_EXPENSE: "factory_pos",
};
