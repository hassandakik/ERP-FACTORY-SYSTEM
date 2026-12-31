// Extracted from ./purchase-orders.ts
import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import {
  postFactoryPartyLineVoucherTx,
  postFactoryVoucherTx,
} from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { resolvePoImportCreditTarget } from "../../services/accounting/poImportAccounting";
import { eq } from "drizzle-orm";
import { getOrCreateLegacyPoAccount } from "../../services/intercompany/legacyPoAccountIdentity";
import { type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import type { InsertPurchaseOrder } from "@shared/schema";
import { getConfiguredIntercompanyCreditAccount } from "../accounting/intercompany";
import type { resolvePurchaseOrderPostingAccounts } from "./resolvePurchaseOrderPostingAccounts";
import type { insertPurchaseOrderWithLines } from "./insertPurchaseOrderWithLines";
import type { resolvePurchaseVoucherDescription } from "./resolvePurchaseVoucherDescription";

export async function postPurchaseOrderVouchers(
  {
    currentCompany,
    parentCompany,
    purchasesAccount,
    poFreight,
    poTotal,
    created,
    descBase,
    containerNum,
  }: Pick<
    Awaited<ReturnType<typeof resolvePurchaseOrderPostingAccounts>>,
    "currentCompany" | "parentCompany" | "purchasesAccount"
  > &
    Pick<
      Extract<Awaited<ReturnType<typeof insertPurchaseOrderWithLines>>, { done: false }>,
      "poFreight" | "poTotal" | "created"
    > &
    Pick<Awaited<ReturnType<typeof resolvePurchaseVoucherDescription>>, "descBase" | "containerNum">,
  voucherDateOverride: string | undefined,
  po: InsertPurchaseOrder,
  tx: DbTransaction
) {
  const voucherDate = voucherDateOverride || (await companyBusinessDate(po.companyId, tx));

  // supplier_partner companies own their supplier relationships directly —
  // they must NOT go through the intercompany branch; the supplier credit
  // must live inside the SP company so its ledger/stats show the balance.
  const isSupplierPartner = currentCompany?.companyType === "supplier_partner";
  const configuredIntercompanyCreditAccount = !isSupplierPartner
    ? await getConfiguredIntercompanyCreditAccount(po.companyId)
    : undefined;
  const configuredIntercompanyCreditAccountId = configuredIntercompanyCreditAccount?.id ?? null;
  if (parentCompany && po.companyId !== parentCompany.id && !isSupplierPartner) {
    const isParentFreight = po.freightPaidBy === "parent" && poFreight.gt(0);
    const poIntercoTotal = isParentFreight ? poTotal.minus(poFreight) : poTotal;
    const freightParentAcctId: number | null = isParentFreight ? (po.freightParentAccountId ?? null) : null;

    const parentCreditAccount =
      configuredIntercompanyCreditAccount ??
      (await getOrCreateLegacyPoAccount(tx, po.companyId, parentCompany.id, "payable"));

    // Phase 22 (C): through the engine, engine-numbered (the PURCH- number
    // carried a timestamp and is read nowhere), same posting identity.
    const { voucher: subsidiaryVoucher } = await postFactoryVoucherTx(tx, {
      companyId: po.companyId,
      voucherType: "Purchase",
      voucherDate,
      description: descBase || `Purchase for PO ${created.poNumber} (${parentCompany.name} paid supplier)`,
      sourceModule: "ERP",
      source: { sourceType: "purchase-order", sourceId: `${po.companyId}:${created.poNumber}`, phase: "purchase" },
      lines: [
        {
          ledgerAccountId: purchasesAccount[0].id,
          debit: poIntercoTotal.toFixed(2),
          narration: `PO ${created.poNumber} - Purchases`,
        },
        ...(isParentFreight
          ? [
              {
                ledgerAccountId: purchasesAccount[0].id,
                debit: poFreight.toFixed(2),
                narration: `PO ${created.poNumber} - Freight (paid by ${parentCompany.name})`,
              },
            ]
          : []),
        {
          ledgerAccountId: parentCreditAccount.id,
          credit: poTotal.toFixed(2),
          narration: `PO ${created.poNumber} - ${parentCompany.name} paid supplier`,
        },
      ],
    });

    await tx
      .update(schema.purchaseOrders)
      .set({ voucherId: subsidiaryVoucher.id })
      .where(eq(schema.purchaseOrders.id, created.id));

    const subsidiaryReceivableAccount = await getOrCreateLegacyPoAccount(
      tx,
      parentCompany.id,
      po.companyId,
      "receivable"
    );

    const intercoNarration = containerNum
      ? `${currentCompany?.name || "Subsidiary"} PO ${created.poNumber} - Container ${containerNum}`
      : `PO ${created.poNumber} - ${currentCompany?.name || "Subsidiary"} owes us`;
    // INTERCO-PARENT-{po}- is read as identity (containerHelpers sync), so
    // the family number is kept with the PO id as its suffix (was Date.now()).
    // The parent's voucher credits the subsidiary's supplier (a party of the
    // other company); the engine refuses a target another company owns, so
    // it goes through the party-line writer (identity, Decimal, exact
    // balance) until the parent-supplier model (G17: due-to/due-from
    // accounts) is decided.
    await postFactoryPartyLineVoucherTx(tx, {
      companyId: parentCompany.id,
      voucherNumber: `INTERCO-PARENT-${created.poNumber}-${created.id}`,
      voucherDate,
      description: descBase
        ? `${descBase} - ${currentCompany?.name || "Subsidiary"}`
        : `Inter-company PO ${created.poNumber} - ${currentCompany?.name || "Subsidiary"}`,
      sourceModule: "ERP",
      source: { sourceType: "purchase-order", sourceId: `${po.companyId}:${created.poNumber}`, phase: "purchase" },
      lines: [
        {
          ledgerAccountId: subsidiaryReceivableAccount.id,
          debit: poTotal.toFixed(2),
          narration: intercoNarration,
        },
        ...(po.supplierId
          ? [{ supplierId: po.supplierId, credit: poIntercoTotal.toFixed(2), narration: intercoNarration }]
          : []),
        ...(isParentFreight && freightParentAcctId
          ? [
              {
                ledgerAccountId: freightParentAcctId,
                credit: poFreight.toFixed(2),
                narration: containerNum
                  ? `Freight - ${currentCompany?.name || "Subsidiary"} PO ${created.poNumber} - Container ${containerNum}`
                  : `Freight - PO ${created.poNumber}`,
              },
            ]
          : []),
      ],
    });
  } else {
    const creditTarget = resolvePoImportCreditTarget({
      companyType: currentCompany?.companyType,
      hasExplicitParentLink: Boolean(parentCompany),
      configuredIntercompanyCreditAccountId,
      supplierId: po.supplierId,
    });
    const { voucher: purchaseVoucher } = await postFactoryVoucherTx(tx, {
      companyId: po.companyId,
      voucherType: "Purchase",
      voucherDate,
      description: descBase || `Purchase for PO ${created.poNumber}`,
      sourceModule: "ERP",
      source: { sourceType: "purchase-order", sourceId: `${po.companyId}:${created.poNumber}`, phase: "purchase" },
      lines: [
        {
          ledgerAccountId: purchasesAccount[0].id,
          debit: poTotal.toFixed(2),
          narration: `PO ${created.poNumber} - Purchases`,
        },
        ...(creditTarget.kind === "intercompany"
          ? [
              {
                ledgerAccountId: creditTarget.ledgerAccountId,
                credit: poTotal.toFixed(2),
                narration: `PO ${created.poNumber} - Intercompany credit`,
              },
            ]
          : creditTarget.supplierId
            ? [
                {
                  supplierId: creditTarget.supplierId,
                  credit: poTotal.toFixed(2),
                  narration: `PO ${created.poNumber} - Supplier`,
                },
              ]
            : []),
      ],
    });

    await tx
      .update(schema.purchaseOrders)
      .set({ voucherId: purchaseVoucher.id })
      .where(eq(schema.purchaseOrders.id, created.id));
  }
}
