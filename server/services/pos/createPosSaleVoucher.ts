// Extracted from ./createSaleService.ts
import { randomUUID } from "node:crypto";
import { salesItems } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { PosSaleResponseItem, PosSaleVoucher } from "./posSaleTypes";
import { buildSaleAccountingLines } from "./postSaleAccounting";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { lockAndFindExistingPosSaleTx } from "./posSaleIdempotency";
import { allocatePhase9PosInvoiceTx } from "../../edge/posOutbox";
import type { DbTransaction } from "../../db";
import type { resolvePosSaleContext } from "./resolvePosSaleContext";

type PosSaleTxResult = { voucher: PosSaleVoucher; saleItems: PosSaleResponseItem[]; replayed: boolean };

export async function createPosSaleVoucher(
  {
    currentCompanyId,
    clientSaleId,
    location,
    grandTotal,
    nativeZmwTotal,
    isCreditSale,
    accountType,
    accountId,
    customerAccount,
    isSpCompany,
    salesAccount,
    spCtx,
    lockedPosCurrency,
    lanCapture,
    voucherDate,
    notes,
    parsedLocationId,
    userId,
    username,
    effectiveShiftId,
  }: Pick<
    Extract<Awaited<ReturnType<typeof resolvePosSaleContext>>, { done: false }>,
    | "currentCompanyId"
    | "clientSaleId"
    | "location"
    | "grandTotal"
    | "nativeZmwTotal"
    | "isCreditSale"
    | "accountType"
    | "accountId"
    | "customerAccount"
    | "isSpCompany"
    | "salesAccount"
    | "spCtx"
    | "lockedPosCurrency"
    | "lanCapture"
    | "voucherDate"
    | "notes"
    | "parsedLocationId"
    | "userId"
    | "username"
    | "effectiveShiftId"
  >,
  tx: DbTransaction
) {
  const existing = await lockAndFindExistingPosSaleTx({
    tx,
    companyId: currentCompanyId,
    clientSaleId,
  });
  if (existing) {
    return {
      done: true as const,
      value: { voucher: existing.voucher, saleItems: existing.saleItems, replayed: true } satisfies Awaited<
        Promise<PosSaleTxResult>
      >,
    };
  }

  // Phase 22 (B): the sale voucher goes through the central engine, which
  // allocates its number (SV-<company>-YYYY-000001). Modern clients send
  // clientSaleId as the retry identity; older callers have none and get a
  // one-shot identity (the clientSaleId lock above stays the replay check).
  const saleLines = await buildSaleAccountingLines(tx, {
    voucherLabel: location.name,
    grandTotal,
    nativeZmwTotal,
    isCreditSale,
    accountType,
    accountId,
    location,
    customerAccount,
    companyId: currentCompanyId,
    isSpCompany,
    salesAccount,
    spCtx,
    currency: lockedPosCurrency.currency,
    exchangeRate: lockedPosCurrency.exchangeRate,
  });
  const lanInvoice = lanCapture ? await allocatePhase9PosInvoiceTx(tx) : null;
  const posted = await postErpVoucherTx(tx, {
    companyId: currentCompanyId,
    voucherType: "Sales",
    ...(lanInvoice ? { voucherNumber: lanInvoice.number } : {}),
    voucherDate,
    description:
      notes ||
      (isCreditSale
        ? `Credit Invoice Sale at ${location.name} - ${customerAccount ? customerAccount.name : undefined}`
        : `POS Sale at ${location.name}`),
    locationId: parsedLocationId,
    currency: lockedPosCurrency.currency,
    exchangeRate: lockedPosCurrency.exchangeRate,
    lines: saleLines,
    source: { type: "pos-sale", id: clientSaleId || `legacy-${randomUUID()}` },
    actor: { userId, username, reason: "POS sale" },
    metadata: {
      locationName: location.name,
      shiftId: effectiveShiftId,
      clientSaleId: clientSaleId || null,
      isCreditSale: !!isCreditSale,
    },
  });
  const txVoucher = posted.voucher;
  if (posted.replayed) {
    const replayedItems = await tx.select().from(salesItems).where(eq(salesItems.voucherId, txVoucher.id));
    return {
      done: true as const,
      value: { voucher: txVoucher, saleItems: replayedItems, replayed: true } satisfies Awaited<
        Promise<PosSaleTxResult>
      >,
    };
  }
  return { done: false as const, lanInvoice, txVoucher };
}
