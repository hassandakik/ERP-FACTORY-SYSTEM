/**
 * server/services/pos/createSaleService.ts
 *
 * POS sale creation, inventory and accounting posting.
 */
import { logger } from "../../lib/logger";
import { inventoryMoney, inventoryQuantity } from "../../lib/inventoryMath";
import { db } from "../../db";
import { storage } from "../../storage";
import { logAudit, runIntercompanyPosTransfer } from "../../routes/helpers/_helpers";
import type { CreatePosSaleParams, CreatePosSaleResult, PosSaleResponseItem, PosSaleVoucher } from "./posSaleTypes";
import { checkIdempotentSale } from "./validateSaleRequest";
import { isGoldenCoastPosCompany, postGoldenCoastPosAccountingTx } from "./goldenCoastPosAccounting";
import { postSaleCogsTx } from "../accounting/perpetualInventory/saleCogs";
import { spDeductionAmount, spPayableAfterDeduction } from "./spDeduction";
import { capturePhase9PosSaleTx } from "../../edge/posOutbox";
import { resolvePosSaleContext } from "./resolvePosSaleContext";
import { createPosSaleVoucher } from "./createPosSaleVoucher";
import { createPosSaleItemsAndRelieveStock } from "./createPosSaleItemsAndRelieveStock";
import { defined } from "@shared/defined";

export async function createPosSale(
  params: CreatePosSaleParams,
  companyType: { isSpCompany: boolean; isGoldenCoast?: boolean }
): Promise<CreatePosSaleResult> {
  const posSaleContext = await resolvePosSaleContext(params, companyType);
  if (posSaleContext.done) return posSaleContext.value;
  const {
    isGoldenCoast,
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
    inventoryValidation,
    canSellNegativeStock,
  } = posSaleContext;

  type PosSaleTxResult = { voucher: PosSaleVoucher; saleItems: PosSaleResponseItem[]; replayed: boolean };
  let goldenCoastSaleDetected = isGoldenCoast;
  let voucherNumber = "";
  let txResult: PosSaleTxResult;
  try {
    txResult = await db.transaction(async (tx): Promise<PosSaleTxResult> => {
      const posSaleVoucher = await createPosSaleVoucher(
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
        },
        tx
      );
      if (posSaleVoucher.done) return posSaleVoucher.value;
      const { lanInvoice, txVoucher } = posSaleVoucher;
      voucherNumber = txVoucher.voucherNumber;

      const posSaleItemsAndRelieveStock = await createPosSaleItemsAndRelieveStock(
        { inventoryValidation, parsedLocationId, canSellNegativeStock, currentCompanyId, txVoucher, isSpCompany },
        tx
      );
      const { txSaleItems, relievedTotal } = posSaleItemsAndRelieveStock;

      goldenCoastSaleDetected = isGoldenCoast || (isSpCompany && (await isGoldenCoastPosCompany(tx, currentCompanyId)));
      if (goldenCoastSaleDetected && !isCreditSale) {
        const payableAmount = Math.max(
          0,
          spPayableAfterDeduction(grandTotal, spDeductionAmount(spCtx.spPosTotalQtySold, spCtx.spPosDeductionPerQty))
        );
        await postGoldenCoastPosAccountingTx({
          tx,
          companyId: currentCompanyId,
          locationId: parsedLocationId,
          clientSaleId: clientSaleId || "",
          revision: "create",
          saleDate: voucherDate,
          amountUsd: grandTotal,
          paymentAccountType: accountType === "bank" ? "bank" : "cash",
          paymentAccountId: accountId,
          supplierPayableAccountId: defined(spCtx.spPosPayableAccountId, "SP POS payable account"),
          payableAmountUsd: payableAmount,
          actor: { userId, username, reason: "Golden Coast itemized POS sale settlement" },
        });
      }

      // Perpetual inventory (wave 8.1): the exact value this sale took out of
      // stock, as its COGS journal. Supplier-partner companies carry their stock
      // in their own sp_stock accounts and are not posted here.
      if (!isSpCompany) {
        await postSaleCogsTx(tx, {
          companyId: currentCompanyId,
          saleVoucherId: txVoucher.id,
          saleVoucherNumber: voucherNumber,
          voucherDate: String(txVoucher.voucherDate),
          locationId: parsedLocationId,
          relieved: relievedTotal,
        });
      }
      if (lanInvoice) {
        const buildCapturePhase9PosSaleTxInput = (): Parameters<typeof capturePhase9PosSaleTx>[2] => ({
          companyId: currentCompanyId,
          localVoucherId: txVoucher.id,
          lanInvoiceNumber: lanInvoice.number,
          locationId: parsedLocationId,
          paymentAccountType: accountType === "credit" ? "credit" : accountType === "bank" ? "bank" : "cash",
          paymentAccountId: Number(accountId),
          actorUserId: String(userId),
          actorUsername: username,
          requestId: String(clientSaleId),
          currency: lockedPosCurrency.currency,
          exchangeRate: lockedPosCurrency.exchangeRate == null ? null : String(lockedPosCurrency.exchangeRate),
          voucherDate,
          notes: typeof notes === "string" && notes ? notes : null,
          items: inventoryValidation.map(({ item }) => ({
            stockItemId: Number(item.stockItemId),
            quantity: inventoryQuantity(item.quantity),
            rate: inventoryMoney(item.rate),
            originalCurrencyRate:
              item.originalCurrencyRate == null || item.originalCurrencyRate === ""
                ? null
                : String(item.originalCurrencyRate),
          })),
        });
        await capturePhase9PosSaleTx(tx, lanInvoice, buildCapturePhase9PosSaleTxInput());
      }

      // Phase 21 (B): the create audit commits with the sale or rolls it back.
      await logAudit(
        {
          userId,
          username,
          companyId: currentCompanyId,
          action: "create",
          tableName: "vouchers",
          recordId: txVoucher.id,
          recordIdentifier: voucherNumber,
          changes: {
            voucherNumber: { old: undefined, new: voucherNumber },
            voucherType: { old: undefined, new: "Sales" },
            saleType: { old: undefined, new: isCreditSale ? "Credit Invoice" : "Cash Sale" },
            location: { old: undefined, new: location.name },
            totalAmount: { old: undefined, new: grandTotal.toFixed(2) },
            date: { old: undefined, new: voucherDate },
            itemCount: { old: undefined, new: txSaleItems.length },
            items: {
              new: txSaleItems.map((item) => ({
                stockItemId: item.stockItemId,
                stockItemName: item.stockItemName,
                code: item.stockItemCode,
                quantity: item.quantity,
                rate: item.rate,
                totalAmount: item.amount,
              })),
            },
            customer: { old: undefined, new: customerAccount ? customerAccount.name : null },
          },
        },
        tx
      );

      return { voucher: txVoucher, saleItems: txSaleItems, replayed: false };
    });
  } catch (error: unknown) {
    const committedRetry = await checkIdempotentSale(currentCompanyId, clientSaleId);
    if (committedRetry) return committedRetry;
    throw error;
  }

  if (txResult.replayed) {
    const existingVoucher = txResult.voucher;
    const existingLocation =
      (existingVoucher.locationId ? await storage.getLocationById(existingVoucher.locationId) : null) ?? null;
    return {
      status: 200,
      body: {
        voucher: existingVoucher,
        location: existingLocation,
        items: txResult.saleItems,
        grandTotal: existingVoucher.totalAmount,
        voucherNumber: existingVoucher.voucherNumber,
        saleDate: existingVoucher.voucherDate,
        isCreditSale: existingVoucher.isCreditSale,
        customer: null,
        _idempotent: true,
      },
    };
  }

  const voucher = txResult.voucher;
  const saleItems = txResult.saleItems;

  if (!goldenCoastSaleDetected && !isCreditSale && accountType === "cash") {
    runIntercompanyPosTransfer(currentCompanyId, accountId, grandTotal, voucherDate, voucher.id).catch((error) =>
      logger.error("[IntercompanyPOS] Unhandled:", { error })
    );
  }

  return {
    status: 200,
    body: {
      voucher,
      location,
      items: saleItems,
      grandTotal: grandTotal.toFixed(2),
      ...(nativeZmwTotal ? { nativeZmwTotal } : {}),
      voucherNumber,
      saleDate: voucherDate,
      isCreditSale,
      customer: customerAccount
        ? { id: customerAccount.id, code: customerAccount.code, name: customerAccount.name }
        : null,
    },
  };
}
