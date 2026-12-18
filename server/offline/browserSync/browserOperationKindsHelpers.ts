// Extracted from ./browserOperationKinds.ts
import { toMoney } from "../../lib/money";
import {
  phase9PurchaseVoucherEnvelope,
  phase9SalesVoucherEnvelope,
  type Phase9AccountingVoucherType,
} from "../../edge/accountingVoucherEnvelope.mjs";
import { supportsCentralGenericVoucher } from "../../services/accounting/genericVoucherPosting";

/** Browser-created records name themselves by a local id in this range, never a cloud id. */
export const BROWSER_LOCAL_REF_BASE = 1_000_000_000;

export interface BrowserActor {
  companyId: number;
  userId: string;
  username: string;
}

export class BrowserOperationRefusal extends Error {
  constructor(code: string) {
    super(code);
    this.name = "BrowserOperationRefusal";
  }
}

export type Body = Record<string, unknown>;

interface BuildContext {
  actor: BrowserActor;
  /** The laptop's device id (a UUID). */
  deviceId: string;
  operationId: string;
  localRef: number;
  /** When the person saved it on the laptop (ISO-8601 UTC). */
  capturedAt: string;
}

export interface BrowserOperationKind {
  stream: "payments" | "stock" | "pos" | "receiving";
  /** The live route whose body this operation carries. */
  route: { method: "POST"; path: string };
  build(input: Body, context: BuildContext): object;
  /** Only a PC may deliver it (POST /api/offline/pc-sync/operations), never a browser. */
  pcOnly?: boolean;
  /** Raw input is only accepted on browser delivery; existing PC envelopes are unchanged. */
  browserOnly?: boolean;
  /**
   * When the route also serves requests the cloud cannot replay, which ones a
   * PC may record; the PC refuses the others before the route runs.
   */
  pcAccepts?(input: unknown): boolean;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function body(value: unknown): Body {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
  }
  return value as Body;
}

export function day(value: unknown, fallback: string): string {
  const text = value == null || value === "" ? fallback : String(value).slice(0, 10);
  if (!DAY.test(text)) throw new BrowserOperationRefusal("OFFLINE_BROWSER_DATE_INVALID");
  return text;
}

export function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/**
 * Reference number for a POS sale saved on a laptop, in the existing offline
 * invoice format (LAN-<4 hex of the device>-<6+ digits>). It is only a
 * reference recorded on the cloud voucher; the sale's own id keeps it from
 * posting twice, and the cloud gives the voucher its normal number.
 */
export function browserInvoiceNumber(deviceId: string, localRef: number): string {
  const device = deviceId.replace(/-/g, "").slice(0, 4).toUpperCase();
  return `LAN-${device}-${String(localRef - BROWSER_LOCAL_REF_BASE).padStart(6, "0")}`;
}

type AccountingVoucherContext = {
  actor: { companyId: number; userId: string; username: string };
  operationId: string;
  localRef: number;
};

/** A sample context: whether a body could be sent, before the route runs. */
const PC_ACCEPTS_PROBE: AccountingVoucherContext = Object.freeze({
  actor: { companyId: 1, userId: "pc", username: "pc" },
  operationId: "00000000-0000-4000-8000-000000000000",
  localRef: 1,
});

const ACCOUNTING_VOUCHER_ENVELOPES = Object.freeze({
  Sales: phase9SalesVoucherEnvelope,
  Purchase: phase9PurchaseVoucherEnvelope,
});

function accountingVoucherEnvelope(
  voucherType: Phase9AccountingVoucherType,
  raw: unknown,
  { actor, operationId, localRef }: AccountingVoucherContext
) {
  const input = body(raw);
  const voucher = body(input.voucher);
  if (voucher.voucherType !== voucherType || !supportsCentralGenericVoucher(input) || !Array.isArray(input.entries)) {
    throw new BrowserOperationRefusal("OFFLINE_PC_VOUCHER_NOT_SUPPORTED");
  }
  const link = (value: unknown) => (value == null || value === "" ? null : Number(value));
  const amount = (value: unknown) => toMoney(String(value == null || value === "" ? "0" : value)).toFixed(2);
  return ACCOUNTING_VOUCHER_ENVELOPES[voucherType]({
    companyId: actor.companyId,
    localVoucherId: localRef,
    actorUserId: actor.userId,
    actorUsername: actor.username,
    requestId: operationId,
    voucher: {
      voucherType,
      voucherDate: day(voucher.voucherDate, ""),
      description: textOrNull(voucher.description),
      locationId: link(voucher.locationId),
      exchangeRate: voucher.exchangeRate == null || voucher.exchangeRate === "" ? null : String(voucher.exchangeRate),
    },
    entries: (input.entries as Array<Record<string, unknown>>).map((entry) => ({
      ledgerAccountId: link(entry.ledgerAccountId),
      bankAccountId: link(entry.bankAccountId),
      fixedAssetId: link(entry.fixedAssetId),
      supplierId: link(entry.supplierId),
      employeeId: link(entry.employeeId),
      customerId: link(entry.customerId),
      factorySupplierId: link(entry.factorySupplierId),
      debitAmount: amount(entry.debitAmount),
      creditAmount: amount(entry.creditAmount),
      narration: textOrNull(entry.narration),
    })),
  });
}

export function accountingVoucherKind(voucherType: Phase9AccountingVoucherType): BrowserOperationKind {
  return {
    stream: "payments",
    route: { method: "POST", path: "/api/vouchers/with-entries" },
    pcOnly: true,
    // Only what the cloud can replay: the envelope's own limits (description,
    // narration, amounts, number of lines) are checked before the route runs.
    pcAccepts: (raw) => {
      try {
        accountingVoucherEnvelope(voucherType, raw, PC_ACCEPTS_PROBE);
        return true;
      } catch {
        return false;
      }
    },
    build: (raw, context) => accountingVoucherEnvelope(voucherType, raw, context),
  };
}
