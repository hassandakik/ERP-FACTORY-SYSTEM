/**
 * Standalone browser offline mode (Phase 13–15): the business operations a
 * laptop's browser may record while it has no internet and later deliver
 * straight to the cloud. No factory LAN server is involved.
 *
 * A browser sends only what the person entered (the same body the live route
 * takes). The cloud adds the signed-in user and company itself and builds the
 * same evidence envelope the Phase 9 replay handlers already apply exactly
 * once, so a browser can never assert another user, company or a computed
 * figure (prices, costs, balances).
 */
import { randomUUID } from "node:crypto";
import { PHASE9_CUSTOMER_CREATE_KIND, phase9CustomerCreateEnvelope } from "../../edge/customerCreateEnvelope.mjs";
import { PHASE9_SUPPLIER_CREATE_KIND, phase9SupplierCreateEnvelope } from "../../edge/supplierEnvelope.mjs";
import { PHASE9_FACTORY_REQUEST_KIND, phase9FactoryRequestEnvelope } from "../../edge/factoryRequestEnvelope.mjs";
import { parseBrowserFactoryScan, BROWSER_RENT_RECEIPT_KIND, parseBrowserRentalReceipt } from "@shared/browserTransactionInput";
import { PHASE9_RECEIVING_KIND, phase9ReceivingEnvelope } from "../../edge/receivingEnvelope.mjs";
import { inventoryMoney, inventoryQuantity } from "../../lib/inventoryMath";
import { toMoney } from "../../lib/money";
import { paymentReceiptEvidence } from "../../edge/paymentOutbox";
import { PHASE9_PAYMENT_KIND, phase9PaymentEnvelope } from "../../edge/paymentEnvelope.mjs";
import { PHASE9_JOURNAL_KIND, phase9JournalEnvelope } from "../../edge/journalEnvelope.mjs";
import { PHASE9_PURCHASE_VOUCHER_KIND, PHASE9_SALES_VOUCHER_KIND } from "../../edge/accountingVoucherEnvelope.mjs";
import {
  PHASE9_STOCK_ADJUST_KIND,
  PHASE9_STOCK_TRANSFER_KIND,
  phase9StockAdjustEnvelope,
  phase9StockTransferEnvelope,
} from "../../edge/stockEnvelope.mjs";
import {
  PHASE9_STOCK_ITEM_CREATE_KIND,
  phase9StockItemCreateEnvelope,
} from "../../edge/stockItemLifecycleEnvelope.mjs";
import { PHASE9_POS_SALE_KIND, phase9PosSaleEnvelope } from "../../edge/posSaleEnvelope.mjs";
import { stockTransferEvidence } from "../../routes/fiscal-transfers/stockTransferOfflineEvidence";
import {
  BrowserOperationRefusal,
  body,
  day,
  textOrNull,
  browserInvoiceNumber,
  accountingVoucherKind,
  type Body,
  type BrowserOperationKind,
} from "./browserOperationKindsHelpers.ts";
export {
  BROWSER_LOCAL_REF_BASE,
  BrowserOperationRefusal,
  browserInvoiceNumber,
  type BrowserActor,
  type BrowserOperationKind,
} from "./browserOperationKindsHelpers.ts";

export const BROWSER_LOCAL_REF_MAX = 2_147_483_647;

function positiveId(value: unknown, code: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new BrowserOperationRefusal(code);
  return id;
}

function decimalOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  return toMoney(String(value)).toFixed();
}

export const BROWSER_OPERATION_KINDS: Readonly<Record<string, BrowserOperationKind>> = Object.freeze({
  // POST /api/vouchers/payment-receipt
  [PHASE9_PAYMENT_KIND]: {
    stream: "payments",
    route: { method: "POST", path: "/api/vouchers/payment-receipt" },
    build(raw, { actor, operationId, localRef }) {
      const input = body(raw);
      if (!Array.isArray(input.entries)) throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
      return phase9PaymentEnvelope({
        companyId: actor.companyId,
        localVoucherId: localRef,
        actorUserId: actor.userId,
        actorUsername: actor.username,
        requestId: operationId,
        voucher: paymentReceiptEvidence({
          voucherType: input.voucherType as string,
          voucherDate: day(input.voucherDate, ""),
          paymentAccountType: input.paymentAccountType as string,
          paymentAccountId: positiveId(input.paymentAccountId, "OFFLINE_BROWSER_ACCOUNT_INVALID"),
          entries: input.entries as Array<{ accountType: string; accountId: number; amount: string }>,
          notes: textOrNull(input.notes),
          optional: input.optional === true,
          currency: String(input.currency || "USD"),
          exchangeRate: input.exchangeRate == null || input.exchangeRate === "" ? null : String(input.exchangeRate),
          effectiveDate: input.effectiveDate ? String(input.effectiveDate) : null,
        }),
      });
    },
  },
  // POST /api/vouchers/journal. Browser input and account policy are narrower than PC input.
  [PHASE9_JOURNAL_KIND]: {
    stream: "payments",
    route: { method: "POST", path: "/api/vouchers/journal" },
    build(raw, { actor, operationId, localRef }) {
      const input = body(raw);
      if (!Array.isArray(input.entries)) throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
      const currency = String(input.currency || "USD").toUpperCase();
      return phase9JournalEnvelope({
        companyId: actor.companyId,
        localVoucherId: localRef,
        actorUserId: actor.userId,
        actorUsername: actor.username,
        requestId: operationId,
        journal: {
          voucherDate: day(input.voucherDate, ""),
          entries: (input.entries as Array<Record<string, unknown>>).map((entry) => ({
            type: entry.type === "CR" ? "CR" : entry.type === "DR" ? "DR" : (String(entry.type) as "DR"),
            accountType: String(entry.accountType) as "ledger",
            accountId: positiveId(entry.accountId, "OFFLINE_BROWSER_ACCOUNT_INVALID"),
            amount: decimalOrNull(entry.amount) ?? "",
            narration: textOrNull(entry.narration),
          })),
          notes: textOrNull(input.notes),
          optional: input.optional === true,
          currency,
          exchangeRate:
            currency === "USD" || input.exchangeRate == null || input.exchangeRate === ""
              ? null
              : String(input.exchangeRate),
          effectiveDate: input.effectiveDate ? day(input.effectiveDate, "") : null,
        },
      });
    },
  },
  // POST /api/vouchers/with-entries (PC only): an accounting Sales or Purchase
  // voucher on the protected central path (USD, active, client request id).
  [PHASE9_SALES_VOUCHER_KIND]: accountingVoucherKind("Sales"),
  [PHASE9_PURCHASE_VOUCHER_KIND]: accountingVoucherKind("Purchase"),
  // Ordinary master-data creates. Desktop continues to send completed envelopes.
  [PHASE9_CUSTOMER_CREATE_KIND]: {
    stream: "payments", route: { method: "POST", path: "/api/customers" }, browserOnly: true,
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      return phase9CustomerCreateEnvelope({
        requestId: operationId, companyId: actor.companyId, actorUserId: actor.userId,
        actorUsername: actor.username, businessDate: capturedAt.slice(0,10),
        localCustomerId: localRef, localLedgerAccountId: null,
        customer: {
          legalName: String(input.legalName ?? "").trim(), phone: textOrNull(input.phone),
          openingBalance: "0", openingBalanceSide: input.openingBalanceSide === "Cr" ? "Cr" : "Dr",
          active: input.active !== false, ledgerAccountId: null,
          statementNote: textOrNull(input.statementNote), paymentTermsDays: input.paymentTermsDays == null ? null : Number(input.paymentTermsDays),
        },
      });
    },
  },
  [PHASE9_SUPPLIER_CREATE_KIND]: {
    stream: "payments", route: { method: "POST", path: "/api/suppliers" }, browserOnly: true,
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      return phase9SupplierCreateEnvelope({
        requestId: operationId, companyId: actor.companyId, actorUserId: actor.userId,
        actorUsername: actor.username, businessDate: capturedAt.slice(0,10), localSupplierId: localRef,
        supplier: {
          legalName: String(input.legalName ?? "").trim(), code: null, email: textOrNull(input.email),
          phone: textOrNull(input.phone), address: textOrNull(input.address), taxId: textOrNull(input.taxId),
          paymentTerms: textOrNull(input.paymentTerms), active: input.active !== false, openingBalance: "0",
        },
      });
    },
  },
  // Browser-only receipt. Its private input is not part of LAN/PC authority.
  [BROWSER_RENT_RECEIPT_KIND]: {
    stream: "payments", route: { method: "POST", path: "/api/offline/queue/properties-rent-receipt" }, browserOnly: true,
    build(raw, { actor, operationId, localRef }) {
      const receipt = parseBrowserRentalReceipt(raw);
      if (receipt.companyId !== actor.companyId || receipt.clientRequestId.toLowerCase() !== operationId) {
        throw new BrowserOperationRefusal("OFFLINE_SCOPE_MISMATCH");
      }
      return {
        kind: BROWSER_RENT_RECEIPT_KIND, requestId: operationId, companyId: actor.companyId,
        actorUserId: actor.userId, actorUsername: actor.username, businessDate: receipt.paymentDate,
        localRef, receipt: { ...receipt, clientRequestId: operationId },
      };
    },
  },
  // Local browser capture; desktop receiving uses its existing finished envelope.
  [PHASE9_RECEIVING_KIND]: {
    stream: "receiving",
    route: { method: "POST", path: "/api/offline/queue/container-offload" },
    browserOnly: true,
    build(raw, { actor, operationId, localRef }) {
      const input = body(raw);
      if (!Array.isArray(input.additionalCharges)) throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
      const ref = (value: unknown) => value == null ? null : positiveId(value, "OFFLINE_BROWSER_ACCOUNT_INVALID");
      const money = (value: unknown) => toMoney(String(value)).toFixed();
      return phase9ReceivingEnvelope({
        companyId: actor.companyId, actorUserId: actor.userId, actorUsername: actor.username,
        requestId: operationId, localOffloadId: localRef,
        containerId: positiveId(input.containerId, "OFFLINE_BROWSER_INPUT_INVALID"),
        locationId: positiveId(input.locationId, "OFFLINE_BROWSER_LOCATION_INVALID"),
        offloadDate: day(input.offloadDate, ""), mode: "create",
        // Browser replay interprets this immutable envelope field as the full
        // prepared PO/cost fingerprint, NOT the LAN quantity-only digest.
        lineDigest: String(input.receivingFingerprint ?? ""),
        offload: {
          duties: money(input.duties), dutiesAccountId: ref(input.dutiesAccountId),
          transportFees: money(input.transportFees), transportAccountId: ref(input.transportAccountId),
          officeCharges: "0", officeChargesAccountId: null, officeChargesCashAccountId: null,
          transferCharges: "0", inventoryCostCorrections: [], agentChargeLines: [],
          additionalCharges: (input.additionalCharges as Body[]).map(line => ({
            description: String(line.description ?? ""), amount: money(line.amount),
            ledgerAccountId: positiveId(line.ledgerAccountId, "OFFLINE_BROWSER_ACCOUNT_INVALID"),
          })),
        },
      });
    },
  },
  // Raw browser input is only two explicitly supported scans. Desktop
  // factory requests still use their own full captured-row envelopes.
  [PHASE9_FACTORY_REQUEST_KIND]: {
    stream: "payments",
    route: { method: "POST", path: "/api/offline/queue/factory-scan" },
    browserOnly: true,
    build(raw, { actor, operationId, localRef }) {
      const input = parseBrowserFactoryScan(raw);
      if (input.companyId !== actor.companyId) throw new BrowserOperationRefusal("OFFLINE_SCOPE_MISMATCH");
      const daily = input.scanType === "daily";
      const route = daily ? "/api/factory/daily-bale-scans" : "/api/factory/dispatch-truck-rides/:id/scan-bale";
      const path = daily ? route : `/api/factory/dispatch-truck-rides/${input.rideId}/scan-bale`;
      return phase9FactoryRequestEnvelope({
        requestId: operationId, companyId: actor.companyId, factoryCompanyId: actor.companyId,
        actorUserId: actor.userId, actorUsername: actor.username, businessDate: input.businessDate,
        method: "POST", route, path, query: "", headers: {}, bodyJson: JSON.stringify(input),
        localRef, localRefs: [], writes: [],
      });
    },
  },
  // POST /api/inventory/quick-adjust
  [PHASE9_STOCK_ADJUST_KIND]: {
    stream: "stock",
    route: { method: "POST", path: "/api/inventory/quick-adjust" },
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      if (input.type !== "add" && input.type !== "subtract") {
        throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
      }
      return phase9StockAdjustEnvelope({
        companyId: actor.companyId,
        localMovementId: localRef,
        stockItemId: positiveId(input.stockItemId, "OFFLINE_BROWSER_ITEM_INVALID"),
        locationId: positiveId(input.locationId, "OFFLINE_BROWSER_LOCATION_INVALID"),
        actorUserId: actor.userId,
        actorUsername: actor.username,
        requestId: operationId,
        direction: input.type,
        quantity: inventoryQuantity(String(input.quantity ?? "")),
        occurredAt: capturedAt,
        businessDate: capturedAt.slice(0, 10),
      });
    },
  },
  // POST /api/stock-transfers
  [PHASE9_STOCK_TRANSFER_KIND]: {
    stream: "stock",
    route: { method: "POST", path: "/api/stock-transfers" },
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      if (!Array.isArray(input.items)) throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
      return phase9StockTransferEnvelope(
        stockTransferEvidence(
          { session: { userId: actor.userId, username: actor.username } } as never,
          { transfer: { id: localRef } },
          {
            companyId: actor.companyId,
            requestId: operationId,
            items: input.items as Array<{ stockItemId: unknown; quantity: unknown }>,
            sourceLocationId: input.sourceLocationId,
            destinationLocationId: input.destinationLocationId,
            effectiveDate: day(input.effectiveDate ?? input.transferDate, capturedAt.slice(0, 10)),
            notes: input.notes,
            optional: input.optional,
            allowNegativeInventory: input.allowNegativeInventory,
          }
        )
      );
    },
  },
  // POST /api/stock-items
  [PHASE9_STOCK_ITEM_CREATE_KIND]: {
    stream: "stock",
    route: { method: "POST", path: "/api/stock-items" },
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      return phase9StockItemCreateEnvelope({
        companyId: actor.companyId,
        actorUserId: actor.userId,
        actorUsername: actor.username,
        requestId: operationId,
        businessDate: capturedAt.slice(0, 10),
        localStockItemId: localRef,
        item: {
          active: input.active !== false,
          categoryId: input.categoryId ? positiveId(input.categoryId, "OFFLINE_BROWSER_INPUT_INVALID") : null,
          code: String(input.code ?? "").trim(),
          gradeId: input.gradeId ? positiveId(input.gradeId, "OFFLINE_BROWSER_INPUT_INVALID") : null,
          name: String(input.name ?? "").trim(),
          openingQty: decimalOrNull(input.openingQty),
          openingRate: decimalOrNull(input.openingRate),
          openingValue: decimalOrNull(input.openingValue),
          reorderLevel: decimalOrNull(input.reorderLevel),
          sellingPrice: decimalOrNull(input.sellingPrice),
          stockGroupId: positiveId(input.stockGroupId, "OFFLINE_BROWSER_INPUT_INVALID"),
          uom: String(input.uom ?? "").trim(),
        },
      });
    },
  },
  // POST /api/pos/sales
  [PHASE9_POS_SALE_KIND]: {
    stream: "pos",
    route: { method: "POST", path: "/api/pos/sales" },
    build(raw, { actor, deviceId, operationId, localRef, capturedAt }) {
      const input = body(raw);
      if (!Array.isArray(input.items)) throw new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
      const credit = input.isCreditSale === true;
      const accountId = input.paymentAccountId ?? input.cashAccountId;
      // Offline, the till's session cash account cannot be looked up: the
      // sale must name the account it was paid into (or be a credit sale).
      const paymentAccountId = positiveId(accountId, "OFFLINE_POS_ACCOUNT_REQUIRED");
      const type = credit
        ? "credit"
        : input.paymentAccountType === "bank" || input.paymentMethod === "bank"
          ? "bank"
          : "cash";
      const currency = String(input.currency || "USD").toUpperCase();
      if (currency !== "USD" && (input.exchangeRate == null || input.exchangeRate === "")) {
        throw new BrowserOperationRefusal("OFFLINE_POS_RATE_REQUIRED");
      }
      return phase9PosSaleEnvelope({
        companyId: actor.companyId,
        localVoucherId: localRef,
        lanInvoiceNumber: browserInvoiceNumber(deviceId, localRef),
        locationId: positiveId(input.locationId, "OFFLINE_BROWSER_LOCATION_INVALID"),
        paymentAccountType: type,
        paymentAccountId,
        actorUserId: actor.userId,
        actorUsername: actor.username,
        requestId: operationId,
        currency,
        exchangeRate: currency === "USD" ? null : String(input.exchangeRate),
        voucherDate: day(input.voucherDate, capturedAt.slice(0, 10)),
        notes: textOrNull(input.notes),
        items: (input.items as Body[]).map((item) => ({
          stockItemId: positiveId(item.stockItemId, "OFFLINE_BROWSER_ITEM_INVALID"),
          quantity: inventoryQuantity(String(item.quantity ?? "")),
          rate: inventoryMoney(String(item.rate ?? "")),
          originalCurrencyRate:
            item.originalCurrencyRate == null || item.originalCurrencyRate === ""
              ? null
              : String(item.originalCurrencyRate),
        })),
      });
    },
  },
});

export function browserOperationKind(kind: unknown): BrowserOperationKind | null {
  return typeof kind === "string" && Object.prototype.hasOwnProperty.call(BROWSER_OPERATION_KINDS, kind)
    ? BROWSER_OPERATION_KINDS[kind]
    : null;
}

/** Fresh id for tests and server-side callers; browsers create their own. */
export function newBrowserOperationId(): string {
  return randomUUID();
}
