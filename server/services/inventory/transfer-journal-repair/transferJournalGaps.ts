import { COMPANY } from "@shared/knownCompanies";

/**
 * The stock transfers of company 1 whose journal lost a movement before 3.45.2.
 *
 * A movement's key named the item but not the source, so the second source of
 * one item was not recorded. Stock itself moved. Each entry is the whole
 * transfer line of the source that is missing.
 */
export interface TransferJournalGap {
  transferId: number;
  stockItemId: number;
  sourceLocationId: number;
  destinationLocationId: number;
  quantity: string;
  unitCost: string;
  /** The revision whose issue was the first to leave this source out. */
  openedByRevision: number;
}

export const TRANSFER_JOURNAL_GAP_COMPANY_ID = COMPANY.HADI;

type GapRow = [transfer: number, item: number, source: number, to: number, quantity: string, cost: string, rev: number];

const GAPS: readonly GapRow[] = [
  [787, 176, 137, 139, "7", "70.83", 0],
  [787, 1629, 137, 139, "1", "195.82", 0],
  [811, 157, 137, 129, "71", "64.50", 0],
  [811, 724, 137, 129, "40", "70.98", 0],
  [811, 1610, 137, 129, "70", "76.39", 0],
  [811, 7561, 137, 129, "50", "64.62", 0],
  [825, 515, 137, 138, "13", "93.90", 0],
  [833, 2307, 137, 138, "3", "84.46", 0],
  [838, 731, 137, 139, "5", "109.47", 74],
  [838, 732, 137, 139, "1", "136.63", 0],
  [846, 515, 137, 129, "350", "95.03", 0],
  [847, 515, 137, 129, "26", "95.10", 0],
  [890, 588, 137, 138, "14", "283.39", 0],
  [985, 2331, 135, 139, "10", "76.07", 0],
];

export const TRANSFER_JOURNAL_GAPS: readonly TransferJournalGap[] = GAPS.map(
  ([transferId, stockItemId, sourceLocationId, destinationLocationId, quantity, unitCost, openedByRevision]) => ({
    transferId,
    stockItemId,
    sourceLocationId,
    destinationLocationId,
    quantity,
    unitCost,
    openedByRevision,
  })
);
