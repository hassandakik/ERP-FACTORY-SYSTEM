// Extracted from ./containerFreightWriteRoutesVoucherResync.ts
import { vouchers, voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import { moneyString } from "../../lib/money";
import type { containerFreightWriteRoutesStep } from "./containerFreightWriteRoutesStep";
import type { containerFreightWriteRoutesStep2 } from "./containerFreightWriteRoutesStep2";
import type { Request } from "express";
import type { DbTransaction } from "../../db";

export type ContainerFreightWriteRoutesStepResult = Awaited<ReturnType<typeof containerFreightWriteRoutesStep>>;

export type ContainerFreightWriteRoutesStep2Result = Awaited<ReturnType<typeof containerFreightWriteRoutesStep2>>;

export async function resyncPurchaseOrderVoucherStep1(
  tx: {
    existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
    voucherTotalMismatch: ContainerFreightWriteRoutesStep2Result["voucherTotalMismatch"];
    newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
    oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
    freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
    freightOwnAccountChanged: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightOwnAccountChanged"];
    freightParentVoucherNeedsUpdate: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightParentVoucherNeedsUpdate"];
    tx: DbTransaction;
    req: Request;
    newHasParentFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasParentFreight"];
    newFreightParentAccountId: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["newFreightParentAccountId"];
    _pfParentId: ContainerFreightWriteRoutesStep2Result["_pfParentId"];
    _isSameCompanyOrNoInterco: ContainerFreightWriteRoutesStep2Result["_isSameCompanyOrNoInterco"];
    newFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreight"];
    newGrandTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newGrandTotal"];
    supplierTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["supplierTotal"];
    _freightNarration: ContainerFreightWriteRoutesStep2Result["_freightNarration"];
    newHasOwnFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasOwnFreight"];
    newFreightOwnAccountId: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreightOwnAccountId"];
  }["tx"],
  newLocalVoucherTotal: {
    existingPO: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["existingPO"];
    voucherTotalMismatch: ContainerFreightWriteRoutesStep2Result["voucherTotalMismatch"];
    newLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newLocalVoucherTotal"];
    oldLocalVoucherTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["oldLocalVoucherTotal"];
    freightPaidByChanged: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["freightPaidByChanged"];
    freightOwnAccountChanged: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightOwnAccountChanged"];
    freightParentVoucherNeedsUpdate: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["freightParentVoucherNeedsUpdate"];
    tx: DbTransaction;
    req: Request;
    newHasParentFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasParentFreight"];
    newFreightParentAccountId: Extract<
      ContainerFreightWriteRoutesStepResult,
      { done: false }
    >["newFreightParentAccountId"];
    _pfParentId: ContainerFreightWriteRoutesStep2Result["_pfParentId"];
    _isSameCompanyOrNoInterco: ContainerFreightWriteRoutesStep2Result["_isSameCompanyOrNoInterco"];
    newFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreight"];
    newGrandTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newGrandTotal"];
    supplierTotal: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["supplierTotal"];
    _freightNarration: ContainerFreightWriteRoutesStep2Result["_freightNarration"];
    newHasOwnFreight: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newHasOwnFreight"];
    newFreightOwnAccountId: Extract<ContainerFreightWriteRoutesStepResult, { done: false }>["newFreightOwnAccountId"];
  }["newLocalVoucherTotal"],
  poVoucherId: number
) {
  // Update voucher total amount
  await tx
    .update(vouchers)
    .set({ totalAmount: moneyString(newLocalVoucherTotal) })
    .where(eq(vouchers.id, poVoucherId));

  const existingEntries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, poVoucherId));
  return { existingEntries };
}
