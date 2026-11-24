// Extracted from ./postIntercompanyImportDocuments.ts — its argument type and the voucher/PO line builders it uses.
import type { ErpVoucherLine } from "../accounting/erpVoucherPosting";
import { technicalProfitNettingLines } from "./technicalProfitNetting";
import { money } from "./containerTradingWorkbook";
import type { postIntercompanyImportTxStep1, postIntercompanyImportTxStep2 } from "./getTradingSetup";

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
    const stockMatch = items.find((i) => i.line === line)!;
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
