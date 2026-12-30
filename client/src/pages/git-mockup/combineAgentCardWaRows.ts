import type { buildAgentCardWaRows } from "./buildAgentCardWaRows";

type WaRows = ReturnType<typeof buildAgentCardWaRows>;

/**
 * One picture from the cards of several companies. Each card is worked out on its own first, as that
 * company's page shows it, so one company's payments never clear another company's containers.
 */
export function combineAgentCardWaRows(cards: WaRows[]): WaRows {
  const [first] = cards;
  if (cards.length === 1) return first;
  // A company settled by its manual entries has nothing left open, as its own card says.
  const settled = (card: WaRows) => card.isReconciledWa && card.waPrepaidRows.length === 0;
  const adjustedBal = cards.reduce((sum, card) => sum + card.adjustedBal, 0);
  return {
    ...first,
    hasAdj: cards.some((card) => card.hasAdj),
    displayBal: cards.reduce((sum, card) => sum + card.displayBal, 0),
    adjustedBal,
    adjIsDebit: adjustedBal >= 0,
    isReconciledWa: cards.every((card) => card.isReconciledWa),
    waPrepaidRows: cards.flatMap((card) => card.waPrepaidRows),
    waRemainingRows: cards.flatMap((card) => card.waRemainingRows),
    waVisibleOpenPartial: cards.flatMap((card) => (settled(card) ? [] : card.waVisibleOpenPartial)),
  };
}
