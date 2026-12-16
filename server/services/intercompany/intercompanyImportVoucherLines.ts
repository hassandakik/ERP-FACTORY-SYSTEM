// Extracted from ./postIntercompanyImportDocuments.ts — its argument type and the voucher/PO line builders it uses.
import type { ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { technicalProfitNettingLines } from "./payment-core/technicalProfitNetting";
import { money } from "./container-trading-workbook/containerTradingWorkbook";
import type { postIntercompanyImportTxStep1, postIntercompanyImportTxStep2 } from "./getTradingSetup";
import { defined } from "@shared/defined";

export type PostIntercompanyImportDocumentsArgs = Pick<
  Awaited<ReturnType<typeof postIntercompanyImportTxStep1>> & Awaited<ReturnType<typeof postIntercompanyImportTxStep2>>,
  | "batch"
  | "external"
  | "input"
  | "mapped"
  | "preview"
  | "results"
  | "source"
  | "sourceCompanyId"
  | "usedNumbers"
  | "userId"
>;

type MappedContainer = PostIntercompanyImportDocumentsArgs["mapped"][number];
type SourcePoGroup = MappedContainer["plan"]["sourcePos"][number];

/** Voucher lines for one original supplier PO: Dr purchases, Cr the external supplier when it is owed anything. */
export function externalSupplierVoucherLines(
  acct: MappedContainer["accounts"],
  group: SourcePoGroup,
  external: PostIntercompanyImportDocumentsArgs["external"]
): ErpVoucherLine[] {
  // The selected supplier receives the FULL landed PO total by default,
  // including freight and other charges; never leave a hidden charge payable.
  const lines: ErpVoucherLine[] = [
    {
      ledgerAccountId: acct.purchase,
      debit: group.grandTotal,
      narration: "External goods and confirmed landed cost",
    },
  ];
  if (money(group.supplierCredit).gt(0))
    lines.push({
      supplierId: external.id,
      credit: group.supplierCredit,
      narration: "Eurogulf/external supplier payable",
    });
  return lines;
}

/** PO line rows for one original supplier PO, each mapped to its source stock item. */
export function sourcePoLineValues(group: SourcePoGroup, items: MappedContainer["items"], poId: number) {
  return group.lines.map((line) => {
    const stockMatch = defined(
      items.find((i) => i.line === line),
      "mapped stock item for PO line"
    );
    return {
      poId,
      stockItemId: stockMatch.sourceItemId,
      itemName: line.itemName,
      quantity: line.quantity,
      rate: line.rate,
      lineTotal: line.lineTotal,
    };
  });
}

/** Voucher lines for the source company's at-cost resale to the destination company. */
export function sourceSaleVoucherLines(
  acct: MappedContainer["accounts"],
  landedTotal: MappedContainer["plan"]["landedTotal"]
): ErpVoucherLine[] {
  return [
    { ledgerAccountId: acct.ar, debit: landedTotal, narration: "Intercompany receivable" },
    {
      ledgerAccountId: acct.sales,
      credit: landedTotal,
      narration: "Intercompany sales at full confirmed cost",
    },
  ];
}

/** Voucher lines that release the purchase cost to COGS on the at-cost resale, with same-voucher technical netting. */
export function sourceCostVoucherLines(
  acct: MappedContainer["accounts"],
  landedTotal: MappedContainer["plan"]["landedTotal"]
): ErpVoucherLine[] {
  return [
    { ledgerAccountId: acct.cogs, debit: landedTotal, narration: "Internal transfer cost" },
    { ledgerAccountId: acct.purchase, credit: landedTotal, narration: "Release original purchase cost" },
    // Same-voucher technical netting: the transfer is at cost and is
    // NOT external revenue or a realized COGS expense for Properties.
    // Leave just Dr intercompany balance / Cr original supplier in
    // the source company's final ledger balances.
    ...technicalProfitNettingLines(acct.sales, acct.cogs, landedTotal),
  ];
}

/** Daybook narration for the source purchase: container - supplier - destination. */
export function sourcePurchaseNarration(containerNumber: string, supplier: string, destination: string): string {
  return [containerNumber, supplier, destination]
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .join(" - ");
}

/**
 * Single source-company Purchase voucher for an imported container. The
 * external purchase (Dr purchases / Cr supplier), the at-cost resale
 * (Dr intercompany receivable / Cr sales) and the cost release with technical
 * netting cancel to Dr intercompany receivable / Cr external supplier.
 */
export function sourceCombinedPurchaseVoucherLines(
  acct: MappedContainer["accounts"],
  plan: MappedContainer["plan"],
  external: PostIntercompanyImportDocumentsArgs["external"]
): ErpVoucherLine[] {
  const credits = plan.sourcePos.filter((group) => money(group.supplierCredit).gt(0));
  const totalCredit = credits.reduce((sum, group) => sum.plus(money(group.supplierCredit)), money(0));
  if (!totalCredit.eq(money(plan.landedTotal))) throw new Error("Source purchase does not reconcile to landed cost");
  return [
    {
      ledgerAccountId: acct.ar,
      debit: plan.landedTotal,
      narration: "Intercompany receivable at full confirmed cost",
    },
    ...credits.map((group) => ({
      supplierId: external.id,
      credit: group.supplierCredit,
      narration: "External supplier payable" + (group.originalPoNumber ? " - " + group.originalPoNumber : ""),
    })),
  ];
}
