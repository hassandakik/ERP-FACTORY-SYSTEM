import { type SQLWrapper, inArray, or } from "drizzle-orm";
import {
  intercompanyTrades,
  intercompanyTradeSourcePos,
  intercompanyTradeLineLinks,
  intercompanyDestinationReceipts,
  intercompanyContainerPayments,
  intercompanyPaymentAllocations,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { boundedEvidence, MAX_EVIDENCE_ROWS } from "../payment-core/cutoverAuditCore";
import type { CutoverDocumentScope } from "./collectCutoverContainers";

const limit = MAX_EVIDENCE_ROWS + 1;

/** Linked trades of the related companies with their orders, lines, receipts, payments and allocations. */
export async function collectLinkedTrades(tx: DbTransaction, scope: CutoverDocumentScope) {
  const { relatedCompanyIds, relevantContainerIds } = scope;
  const relatedPair = or(
    inArray(intercompanyTrades.sourceCompanyId, relatedCompanyIds),
    inArray(intercompanyTrades.destinationCompanyId, relatedCompanyIds),
    inArray(intercompanyTrades.physicalContainerId, relevantContainerIds)
  );
  const trades = boundedEvidence(
    await tx.select().from(intercompanyTrades).where(relatedPair).orderBy(intercompanyTrades.id).limit(limit),
    "linked trades"
  );
  const relevantTradeIds = tx.select({ id: intercompanyTrades.id }).from(intercompanyTrades).where(relatedPair);
  const tradeSourcePos = boundedEvidence(
    await tx
      .select()
      .from(intercompanyTradeSourcePos)
      .where(inArray(intercompanyTradeSourcePos.tradeId, relevantTradeIds))
      .orderBy(intercompanyTradeSourcePos.id)
      .limit(limit),
    "linked source POs"
  );
  const tradeLineLinks = boundedEvidence(
    await tx
      .select()
      .from(intercompanyTradeLineLinks)
      .where(inArray(intercompanyTradeLineLinks.tradeId, relevantTradeIds))
      .orderBy(intercompanyTradeLineLinks.id)
      .limit(limit),
    "linked PO lines"
  );
  const tradeReceipts = boundedEvidence(
    await tx
      .select()
      .from(intercompanyDestinationReceipts)
      .where(inArray(intercompanyDestinationReceipts.tradeId, relevantTradeIds))
      .orderBy(intercompanyDestinationReceipts.id)
      .limit(limit),
    "linked receipts"
  );
  const { payments, allocations } = await collectLinkedPayments(tx, relatedCompanyIds, relevantTradeIds);
  return { trades, tradeSourcePos, tradeLineLinks, tradeReceipts, payments, allocations };
}

async function collectLinkedPayments(tx: DbTransaction, relatedCompanyIds: number[], relevantTradeIds: SQLWrapper) {
  const paymentScope = or(
    inArray(intercompanyContainerPayments.sourceCompanyId, relatedCompanyIds),
    inArray(intercompanyContainerPayments.destinationCompanyId, relatedCompanyIds)
  );
  const payments = boundedEvidence(
    await tx
      .select()
      .from(intercompanyContainerPayments)
      .where(paymentScope)
      .orderBy(intercompanyContainerPayments.id)
      .limit(limit),
    "linked payments"
  );
  const relevantPaymentIds = tx
    .select({ id: intercompanyContainerPayments.id })
    .from(intercompanyContainerPayments)
    .where(paymentScope);
  const allocations = boundedEvidence(
    await tx
      .select()
      .from(intercompanyPaymentAllocations)
      .where(
        or(
          inArray(intercompanyPaymentAllocations.paymentId, relevantPaymentIds),
          inArray(intercompanyPaymentAllocations.tradeId, relevantTradeIds)
        )
      )
      .orderBy(intercompanyPaymentAllocations.id)
      .limit(limit),
    "payment allocations"
  );
  return { payments, allocations };
}
