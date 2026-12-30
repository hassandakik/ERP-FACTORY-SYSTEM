import { cents } from "./payment-core/tradeRevisionMath";
import { sumMoney, toMoney } from "../../lib/money";
import { replayPartialReturnHistory } from "./partialReturnHistoricalReplay";
import type { collectPartialReturnReplayEvidence } from "./previewPartialReturnReceiptAmendment";

export type Diagnostic = Awaited<ReturnType<typeof collectPartialReturnReplayEvidence>> & {
  status: "evidence-only";
  applyAvailable: boolean;
  reviewFingerprint: string;
};
type Article = Diagnostic["stock"][number];
type Movement = Article["movements"][number];
type Sale = Diagnostic["financial"]["sales"][number];
type LedgerLeg = Diagnostic["financial"]["ledger"][number];
type Step = Parameters<typeof replayPartialReturnHistory>[0]["steps"][number];
type Evidence = Pick<Diagnostic, "financial" | "partial" | "plan"> & { accountingMode: AccountingMode };

function refused(code: string): never {
  throw Error(code);
}
function only<T>(rows: T[], code: string): T {
  if (rows.length !== 1) refused(code);
  return rows[0];
}
function validateVoucher(legs: LedgerLeg[], amount: string) {
  if (!legs.length || legs.some((leg) => leg.optional || !!leg.deletedAt || leg.reversalOf !== null))
    refused("VOUCHER_NOT_POSTED");
  const debit = sumMoney(legs.map((leg) => leg.debit));
  const credit = sumMoney(legs.map((leg) => leg.credit));
  if (!debit.eq(credit) || !debit.eq(amount)) refused("VOUCHER_UNBALANCED_OR_WRONG_AMOUNT");
}
function inventoryAccount(financial: Diagnostic["financial"]) {
  const receiptLegs = financial.ledger.filter((leg) => leg.voucherId === financial.originalIds[0]);
  validateVoucher(receiptLegs, receiptLegs[0]?.total ?? "0");
  const receiptDebit = only(
    receiptLegs.filter((leg) => cents(leg.debit ?? "0").gt(0)),
    "RECEIPT_INVENTORY_ACCOUNT_AMBIGUOUS"
  );
  if (!receiptDebit.ledgerAccountId) refused("RECEIPT_INVENTORY_ACCOUNT_MISSING");
  return receiptDebit.ledgerAccountId;
}
function saleRelief(sale: Sale) {
  if (sale.valueMoved == null || !cents(sale.valueMoved).eq(sale.totalCost) || cents(sale.valueMoved).lte(0))
    refused("SALE_COST_EVIDENCE_MISSING_OR_INCONSISTENT");
  return cents(sale.valueMoved);
}
function verifySaleCogs(financial: Diagnostic["financial"], saleId: number, companyId: number) {
  const posting = only(
    financial.cogs.filter((row) => row.saleId === String(saleId)),
    "SALE_COGS_POSTING_MISSING"
  );
  const sales = financial.sales.filter((row) => row.voucherId === saleId);
  const relief = sumMoney(sales.map(saleRelief));
  const legs = financial.ledger.filter((row) => row.voucherId === posting.voucherId);
  validateVoucher(legs, relief.toFixed(2));
  if (legs.some((row) => row.companyId !== companyId)) refused("SALE_COGS_COMPANY_MISMATCH");
  const credit = only(
    legs.filter((row) => cents(row.credit ?? "0").gt(0)),
    "SALE_COGS_INVENTORY_CREDIT_AMBIGUOUS"
  );
  if (credit.ledgerAccountId !== inventoryAccount(financial)) refused("SALE_COGS_INVENTORY_ACCOUNT_MISMATCH");
  return posting.voucherId;
}
function verifyPeriodicSale(financial: Diagnostic["financial"], saleId: number, companyId: number) {
  if (financial.cogs.some((row) => row.saleId === String(saleId))) refused("PERIODIC_SALE_HAS_COGS_JOURNAL");
  const sales = financial.sales.filter((row) => row.voucherId === saleId);
  const revenue = sumMoney(sales.map((row) => row.totalSales));
  const legs = financial.ledger.filter((row) => row.voucherId === saleId);
  validateVoucher(legs, revenue.toFixed(2));
  if (legs.some((row) => row.companyId !== companyId)) refused("PERIODIC_SALE_COMPANY_MISMATCH");
}
type AccountingMode = "periodic" | "perpetual";
function exactSaleStep(evidence: Evidence, article: Article, movement: Movement, companyId: number): Step {
  const saleId = Number(movement.sourceId);
  if (!Number.isSafeInteger(saleId) || saleId <= 0) refused("SALE_SOURCE_ID_INVALID");
  const sale = only(
    evidence.financial.sales.filter((row) => row.voucherId === saleId && row.stockItemId === article.item.stockItemId),
    "SALE_LINE_AMBIGUOUS"
  );
  if (!toMoney(sale.quantity).eq(toMoney(movement.quantityDelta).negated())) refused("SALE_QUANTITY_MISMATCH");
  if (evidence.accountingMode === "periodic") verifyPeriodicSale(evidence.financial, saleId, companyId);
  else verifySaleCogs(evidence.financial, saleId, companyId);
  return {
    id: movement.id,
    type: "sale",
    quantity: sale.quantity,
    value: saleRelief(sale).toFixed(2),
    sale: { id: sale.id, cost: sale.totalCost, revenue: sale.totalSales },
  };
}
function exactReturnStep(evidence: Evidence, article: Article, movement: Movement): Step {
  if (movement.sourceId !== String(evidence.partial.revisionId)) refused("RETURN_REVISION_MISMATCH");
  const rows = evidence.partial.rows.filter((row) => row.receiptItemId === article.item.id);
  const qty = sumMoney(rows.map((row) => row.quantity));
  const relief = sumMoney(rows.map((row) => row.inventoryRelief));
  if (!qty.eq(toMoney(movement.quantityDelta).negated())) refused("RETURN_QUANTITY_MISMATCH");
  const value = only(
    article.values.filter((v) => v.sourceType === movement.sourceType && v.sourceId === movement.sourceId),
    "RETURN_VALUE_EVIDENCE_AMBIGUOUS"
  );
  if (!cents(value.valueDelta).eq(relief.negated()) || !toMoney(value.quantityDelta).eq(qty.negated()))
    refused("RETURN_VALUE_EVIDENCE_MISMATCH");
  return { id: movement.id, type: "return", quantity: qty.toFixed(3), value: relief.toFixed(2) };
}
function qualifiedIssue(evidence: Evidence, article: Article, movement: Movement, companyId: number): Step {
  if (movement.reversalOfMovementId !== null || movement.movementKind !== "issue")
    refused("UNSUPPORTED_DOWNSTREAM_MOVEMENT");
  if (movement.sourceType === "pos-sale") return exactSaleStep(evidence, article, movement, companyId);
  if (movement.sourceType === "linked-receipt-partial-return") return exactReturnStep(evidence, article, movement);
  refused("UNSUPPORTED_DOWNSTREAM_MOVEMENT");
}
function articleSteps(evidence: Evidence, article: Article, companyId: number) {
  const index = article.movements.findIndex((row) => row.id === article.item.canonicalMovementId);
  if (index < 0) refused("ORIGINAL_RECEIPT_MOVEMENT_MISSING");
  const movement = article.movements[index];
  if (!toMoney(movement.quantityDelta).eq(article.item.quantity) || movement.movementKind !== "receipt")
    refused("ORIGINAL_RECEIPT_MOVEMENT_MISMATCH");
  const qty = article.item.quantity,
    value = article.item.valueMoved;
  const first: Step = { id: movement.id, type: "receipt", quantity: qty, value };
  return [first, ...article.movements.slice(index + 1).map((row) => qualifiedIssue(evidence, article, row, companyId))];
}
function qualifyArticle(evidence: Evidence, article: Article, companyId: number) {
  const plan = only(
    evidence.plan.original.filter((row) => row.stockItemId === article.item.stockItemId),
    "ORIGINAL_ALLOCATION_MISSING"
  );
  if (!toMoney(plan.quantity).eq(article.item.quantity) || !cents(plan.value).eq(article.item.valueMoved))
    refused("ORIGINAL_ALLOCATION_MISMATCH");
  const next = evidence.plan.amended.find((row) => row.stockItemId === article.item.stockItemId);
  if (!article.current) refused("CURRENT_BALANCE_MISSING");
  const replay = replayPartialReturnHistory({
    opening: {
      quantity: article.image.before.quantity,
      value: article.image.before.totalValue,
      rate: article.image.before.costMemory,
    },
    current: {
      quantity: article.current.quantity,
      value: article.current.totalValue,
      rate: article.current.averageRate,
    },
    steps: articleSteps(evidence, article, companyId),
    amended: next ? { quantity: next.quantity, value: next.value } : { quantity: "0", value: "0" },
  });
  return { stockItemId: article.item.stockItemId, ...replay };
}

/** An offline, non-posting qualifier. Unknown events stop rather than guess. */
export function qualifyPartialReturnReplay(diagnostic: Diagnostic, accountingMode: AccountingMode = "perpetual") {
  const [sourceCompanyId, destinationCompanyId] = diagnostic.companyIds;
  if (!sourceCompanyId || !destinationCompanyId || sourceCompanyId === destinationCompanyId)
    refused("INVALID_COMPANY_PAIR");
  const proposals = diagnostic.stock.map((article) =>
    qualifyArticle({ ...diagnostic, accountingMode }, article, destinationCompanyId)
  );
  const inventoryDelta = sumMoney(proposals.map((row) => row.inventoryDelta));
  const cogsDelta = sumMoney(proposals.map((row) => row.cogsDelta));
  const removedReturnVariance = cents(diagnostic.partial.inventoryRelief).minus(diagnostic.partial.totalCredit);
  if (!inventoryDelta.plus(cogsDelta).eq(removedReturnVariance)) refused("REPLAY_VALUE_NOT_CONSERVED");
  return {
    status: "stock-and-cogs-proven" as const,
    sourceCompanyId,
    destinationCompanyId,
    proposals,
    inventoryDelta: inventoryDelta.toFixed(2),
    cogsDelta: cogsDelta.toFixed(2),
    removedReturnVariance: removedReturnVariance.toFixed(2),
    applyAvailable: false,
  };
}
