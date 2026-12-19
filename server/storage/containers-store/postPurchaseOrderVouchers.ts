// Extracted from ./purchase-orders.ts
import {
  postFactoryPartyLineVoucherTx,
  postFactoryVoucherTx,
} from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { resolvePoImportCreditTarget } from "../../services/accounting/poImportAccounting";
import { eq, and, isNull } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import type { InsertPurchaseOrder } from "@shared/schema";
import { getConfiguredIntercompanyCreditAccount } from "../accounting/intercompany";
import type { resolvePurchaseOrderPostingAccounts } from "./resolvePurchaseOrderPostingAccounts";
import type { insertPurchaseOrderWithLines } from "./insertPurchaseOrderWithLines";
import type { resolvePurchaseVoucherDescription } from "./resolvePurchaseVoucherDescription";

export async function postPurchaseOrderVouchers(
  posting: PurchasePosting,
  voucherDateOverride: string | undefined,
  po: InsertPurchaseOrder,
  tx: DbTransaction
) {
  const { currentCompany, parentCompany, purchasesAccount, poFreight, poTotal, created, descBase, containerNum } =
    posting;
  const voucherDate = voucherDateOverride || new Date().toISOString().split("T")[0];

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

    const parentCreditAccount = await getParentCredit(tx, po, parentCompany, configuredIntercompanyCreditAccount);

    // Phase 22 (C): through the engine, engine-numbered (the PURCH- number
    // carried a timestamp and is read nowhere), same posting identity.
    const postPurchaseVoucher = () =>
      postFactoryVoucherTx(tx, {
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
            ledgerAccountId: parentCreditAccount[0].id,
            credit: poTotal.toFixed(2),
            narration: `PO ${created.poNumber} - ${parentCompany.name} paid supplier`,
          },
        ],
      });
    const { voucher: subsidiaryVoucher } = await postPurchaseVoucher();

    await tx
      .update(schema.purchaseOrders)
      .set({ voucherId: subsidiaryVoucher.id })
      .where(eq(schema.purchaseOrders.id, created.id));

    const subsidiaryReceivableAccount = await getSubsidiaryReceivable(tx, parentCompany.id, currentCompany);
    const subsidiaryLabel = currentCompany?.name || "Subsidiary";
    const intercoNarration = containerNum
      ? `${subsidiaryLabel} PO ${created.poNumber} - Container ${containerNum}`
      : `PO ${created.poNumber} - ${subsidiaryLabel} owes us`;
    // INTERCO-PARENT-{po}- is read as identity (containerHelpers sync), so
    // the family number is kept with the PO id as its suffix (was Date.now()).
    // The parent's voucher credits the subsidiary's supplier (a party of the
    // other company); the engine refuses a target another company owns, so
    // it goes through the party-line writer (identity, Decimal, exact
    // balance) until the parent-supplier model (G17: due-to/due-from
    // accounts) is decided.
    const postParentVoucher = () =>
      postFactoryPartyLineVoucherTx(tx, {
        companyId: parentCompany.id,
        voucherNumber: `INTERCO-PARENT-${created.poNumber}-${created.id}`,
        voucherDate,
        description: descBase
          ? `${descBase} - ${subsidiaryLabel}`
          : `Inter-company PO ${created.poNumber} - ${subsidiaryLabel}`,
        sourceModule: "ERP",
        source: { sourceType: "purchase-order", sourceId: `${po.companyId}:${created.poNumber}`, phase: "purchase" },
        lines: [
          {
            ledgerAccountId: subsidiaryReceivableAccount[0].id,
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
                    ? `Freight - ${subsidiaryLabel} PO ${created.poNumber} - Container ${containerNum}`
                    : `Freight - PO ${created.poNumber}`,
                },
              ]
            : []),
        ],
      });
    await postParentVoucher();
  } else {
    await postPurchase(tx, po, posting, voucherDate, configuredIntercompanyCreditAccountId);
  }
}

async function getSubsidiaryReceivable(
  tx: DbTransaction,
  parentId: number,
  currentCompany: Awaited<ReturnType<typeof resolvePurchaseOrderPostingAccounts>>["currentCompany"]
) {
  const subsidiaryCode = currentCompany?.name?.toUpperCase().replace(/\s+/g, "_") + "_CREDIT" || "SUBSIDIARY_CREDIT";
  const subsidiaryName = (currentCompany?.name || "Subsidiary") + " Credit";

  let subsidiaryReceivableAccount = await tx
    .select()
    .from(schema.ledgerAccounts)
    .where(
      and(
        eq(schema.ledgerAccounts.companyId, parentId),
        eq(schema.ledgerAccounts.code, subsidiaryCode),
        isNull(schema.ledgerAccounts.deletedAt)
      )
    )
    .limit(1);

  if (!subsidiaryReceivableAccount.length) {
    const [newAccount] = await tx
      .insert(schema.ledgerAccounts)
      .values({
        companyId: parentId,
        code: subsidiaryCode,
        name: subsidiaryName,
        accountType: "Asset",
        subType: "Current Asset",
        openingBalance: "0",
        openingBalanceSide: "Dr",
      })
      .returning();
    subsidiaryReceivableAccount = [newAccount];
  }
  return subsidiaryReceivableAccount;
}

type PurchasePosting = Pick<
  Awaited<ReturnType<typeof resolvePurchaseOrderPostingAccounts>>,
  "currentCompany" | "parentCompany" | "purchasesAccount"
> &
  Pick<
    Extract<Awaited<ReturnType<typeof insertPurchaseOrderWithLines>>, { done: false }>,
    "poFreight" | "poTotal" | "created"
  > &
  Pick<Awaited<ReturnType<typeof resolvePurchaseVoucherDescription>>, "descBase" | "containerNum">;
async function postPurchase(
  tx: DbTransaction,
  po: InsertPurchaseOrder,
  posting: PurchasePosting,
  voucherDate: string,
  configuredIntercompanyCreditAccountId: number | null
) {
  const { currentCompany, parentCompany, created, descBase, purchasesAccount, poTotal } = posting;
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

async function getParentCredit(
  tx: DbTransaction,
  po: InsertPurchaseOrder,
  parentCompany: NonNullable<PurchasePosting["parentCompany"]>,
  configuredIntercompanyCreditAccount: Awaited<ReturnType<typeof getConfiguredIntercompanyCreditAccount>> | null
) {
  const parentCreditCode = parentCompany.name.toUpperCase().replace(/\s+/g, "_") + "_CREDIT";
  const parentCreditName = parentCompany.name + " Credit";

  let parentCreditAccount = configuredIntercompanyCreditAccount
    ? [configuredIntercompanyCreditAccount]
    : await tx
        .select()
        .from(schema.ledgerAccounts)
        .where(
          and(
            eq(schema.ledgerAccounts.companyId, po.companyId),
            eq(schema.ledgerAccounts.code, parentCreditCode),
            isNull(schema.ledgerAccounts.deletedAt)
          )
        )
        .limit(1);

  if (!parentCreditAccount.length) {
    const [newAccount] = await tx
      .insert(schema.ledgerAccounts)
      .values({
        companyId: po.companyId,
        code: parentCreditCode,
        name: parentCreditName,
        accountType: "Liability",
        subType: "Current Liability",
        openingBalance: "0",
        openingBalanceSide: "Cr",
      })
      .returning();
    parentCreditAccount = [newAccount];
  }
  return parentCreditAccount;
}
