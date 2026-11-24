// Extracted from ./createSaleService.ts
import type { CreatePosSaleParams, CreatePosSaleResult } from "./posSaleTypes";
import { preparePosSale } from "./createSaleServicePrepare";

export async function resolvePosSaleContext(
  params: CreatePosSaleParams,
  companyType: { isSpCompany: boolean; isGoldenCoast?: boolean }
) {
  const css1 = await preparePosSale({ params, companyType });
  if (css1.done) return { done: true as const, value: css1.value satisfies Awaited<Promise<CreatePosSaleResult>> };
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
  } = css1;
  return {
    done: false as const,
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
  };
}
