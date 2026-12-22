// Extracted from ./historicalSalesCostRepairSales.ts
import Decimal from "decimal.js";
import {
  repairQuantity,
  posJournalCostIsNotInventoryRate,
  type HistoricalSalesRepairMovement,
  type HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { RepairCheck, SaleRow, d } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { CanonicalSaleEvidence } from "./historicalSalesCostRepairEvidence";

export function buildCanonicalSalesReplay(
  sales: {
    companyId: number;
    sales: SaleRow[];
    canonicalStart: Date | null;
    canonical: HistoricalSalesRepairMovement[];
    checks: RepairCheck[];
    canonicalSaleEvidence: Map<string, CanonicalSaleEvidence>;
    canonicalSaleKeys: Set<string>;
    legacyMovements: HistoricalSalesRepairMovement[];
  }["sales"],
  canonicalSaleEvidence: {
    companyId: number;
    sales: SaleRow[];
    canonicalStart: Date | null;
    canonical: HistoricalSalesRepairMovement[];
    checks: RepairCheck[];
    canonicalSaleEvidence: Map<string, CanonicalSaleEvidence>;
    canonicalSaleKeys: Set<string>;
    legacyMovements: HistoricalSalesRepairMovement[];
  }["canonicalSaleEvidence"],
  checks: {
    companyId: number;
    sales: SaleRow[];
    canonicalStart: Date | null;
    canonical: HistoricalSalesRepairMovement[];
    checks: RepairCheck[];
    canonicalSaleEvidence: Map<string, CanonicalSaleEvidence>;
    canonicalSaleKeys: Set<string>;
    legacyMovements: HistoricalSalesRepairMovement[];
  }["checks"],
  companyId: {
    companyId: number;
    sales: SaleRow[];
    canonicalStart: Date | null;
    canonical: HistoricalSalesRepairMovement[];
    checks: RepairCheck[];
    canonicalSaleEvidence: Map<string, CanonicalSaleEvidence>;
    canonicalSaleKeys: Set<string>;
    legacyMovements: HistoricalSalesRepairMovement[];
  }["companyId"],
  canonical: {
    companyId: number;
    sales: SaleRow[];
    canonicalStart: Date | null;
    canonical: HistoricalSalesRepairMovement[];
    checks: RepairCheck[];
    canonicalSaleEvidence: Map<string, CanonicalSaleEvidence>;
    canonicalSaleKeys: Set<string>;
    legacyMovements: HistoricalSalesRepairMovement[];
  }["canonical"]
) {
  const directCanonicalProposals = new Map<number, HistoricalSalesRepairProposal>();

  const saleQuantityByEvidenceKey = sumSaleQuantities(sales);

  const canonicalSaleLifecycleCorrections: HistoricalSalesRepairMovement[] = [];

  for (const [key, evidence] of canonicalSaleEvidence) {
    const [voucherIdText, locationIdText, stockItemIdText] = key.split(":");
    const expectedQuantity = saleQuantityByEvidenceKey.get(key);
    if (!expectedQuantity) continue;
    if (evidence.latestNegativeRate === null) {
      checks.push({
        companyId,
        locationId: Number(locationIdText),
        stockItemId: Number(stockItemIdText),
        code: "CANONICAL_SALE_RATE_MISSING",
        status: "block",
        detail: `Voucher ${voucherIdText} latest canonical sale mutation has no priced outbound issue`,
      });
      continue;
    }
    if (!evidence.latestNegativeQuantity.eq(expectedQuantity)) {
      checks.push({
        companyId,
        locationId: Number(locationIdText),
        stockItemId: Number(stockItemIdText),
        code: "CANONICAL_SALE_QUANTITY_DRIFT",
        status: "warning",
        expected: expectedQuantity.toFixed(3),
        actual: evidence.latestNegativeQuantity.toFixed(3),
        detail: `Voucher ${voucherIdText} quantity differs from its latest canonical issue batch; the exact transaction-time cost rate is still pinned by the matching latest mutation timestamp`,
      });
    }
    if (evidence.latestNegativeRates.size > 1) {
      checks.push({
        companyId,
        locationId: Number(locationIdText),
        stockItemId: Number(stockItemIdText),
        code: "CANONICAL_SALE_MULTI_RATE_RECONCILED",
        status: "warning",
        expected: evidence.latestNegativeRate.toFixed(2),
        actual: [...evidence.latestNegativeRates].sort().join(","),
        detail: `Voucher ${voucherIdText} latest canonical issue batch contains multiple recorded rates; using its quantity-weighted recorded cost`,
      });
    }

    const desiredSignedQuantity = repairQuantity(expectedQuantity.negated());
    const correctionDelta = repairQuantity(desiredSignedQuantity.minus(evidence.totalSignedQuantity));
    if (!correctionDelta.isZero()) {
      const { correctionAtLiveRate, correctionRate, anchorMovement } = resolveCorrectionPricing(
        correctionDelta,
        evidence
      );

      const recordCorrection = () => {
        if (!correctionRate || evidence.anchorCanonicalId <= 0 || !anchorMovement) {
          checks.push({
            companyId,
            locationId: Number(locationIdText),
            stockItemId: Number(stockItemIdText),
            code: "CANONICAL_SALE_LIFECYCLE_CORRECTION_UNPROVEN",
            status: "block",
            expected: desiredSignedQuantity.toFixed(3),
            actual: evidence.totalSignedQuantity.toFixed(3),
            detail: `Voucher ${voucherIdText} canonical lifecycle differs from the current sale but has no direct rate anchor for the missing inventory effect`,
          });
        } else {
          canonicalSaleLifecycleCorrections.push({
            movementId: `canonical-correction:${evidence.anchorCanonicalId}:${voucherIdText}:${locationIdText}:${stockItemIdText}`,
            companyId,
            locationId: Number(locationIdText),
            stockItemId: Number(stockItemIdText),
            occurredAt: anchorMovement.occurredAt,
            createdAt: new Date(evidence.latestMutationAt).toISOString(),
            sequence: evidence.anchorCanonicalId * 10 + 9,
            quantityDelta: correctionDelta.toFixed(3),
            unitCost: correctionAtLiveRate ? null : correctionRate.toFixed(2),
            sourceType: "canonical-sale-lifecycle-correction",
            sourceId: voucherIdText,
            evidence: "canonical",
          });
          checks.push({
            companyId,
            locationId: Number(locationIdText),
            stockItemId: Number(stockItemIdText),
            code: "CANONICAL_SALE_LIFECYCLE_CORRECTION",
            status: "pass",
            expected: desiredSignedQuantity.toFixed(3),
            actual: evidence.totalSignedQuantity.toFixed(3),
            detail: `Voucher ${voucherIdText} replay adds ${correctionDelta.toFixed(
              3
            )} units at its latest canonical mutation to match the current immutable sale state`,
          });
        }
      };
      recordCorrection();
    }
  }

  const canonicalForReplay = [...canonical, ...canonicalSaleLifecycleCorrections];

  // POS edits/deletes before the 2026-09-11 valuation hardening wrote a
  // reversal receipt followed by a replacement issue. Those canonical rows are
  // excellent lifecycle evidence but not exact valuation evidence: the
  // reversal used the then-live inventory average, while the journal unit_cost
  // stored the old sale-line cost. Build an alternate replay that collapses
  // each POS lifecycle to the final active sale state. It is never trusted on
  // its own: later forward proof accepts it only when it reproduces the
  // immutable Phase 3 checkpoint exactly.
  const normalizedCanonicalPosReplay: HistoricalSalesRepairMovement[] = canonical.filter(
    (movement) => movement.sourceType !== "pos-sale"
  );
  return { directCanonicalProposals, saleQuantityByEvidenceKey, canonicalForReplay, normalizedCanonicalPosReplay };
}

function getAnchorMovement(evidence: CanonicalSaleEvidence) {
  return (
    evidence.latestNegativeMovements[evidence.latestNegativeMovements.length - 1] ??
    evidence.latestPositiveMovements[evidence.latestPositiveMovements.length - 1] ??
    evidence.movements[evidence.movements.length - 1]
  );
}

function sumSaleQuantities(sales: SaleRow[]) {
  const saleQuantityByEvidenceKey = new Map<string, Decimal>();
  for (const sale of sales) {
    if (!sale.location_id) continue;
    const key = `${sale.voucher_id}:${sale.location_id}:${sale.stock_item_id}`;
    saleQuantityByEvidenceKey.set(
      key,
      repairQuantity((saleQuantityByEvidenceKey.get(key) ?? new Decimal(0)).plus(d(sale.quantity).abs()))
    );
  }
  return saleQuantityByEvidenceKey;
}

function resolveCorrectionPricing(correctionDelta: Decimal, evidence: CanonicalSaleEvidence) {
  const rateSource = correctionDelta.lt(0)
    ? evidence.latestNegativeMovements
    : evidence.latestPositiveMovements.length > 0
      ? evidence.latestPositiveMovements
      : evidence.latestNegativeMovements;
  // V47: edit legs journal the old sale-line cost, not the live rate the
  // missing effect was executed at, so such a correction is unpriced.
  const correctionAtLiveRate =
    rateSource.length > 0 && rateSource.every((rateMovement) => posJournalCostIsNotInventoryRate(rateMovement));
  const correctionRate = correctionDelta.lt(0)
    ? evidence.latestNegativeRate
    : (evidence.latestPositiveRate ?? evidence.latestNegativeRate);
  const anchorMovement = getAnchorMovement(evidence);
  return { correctionAtLiveRate, correctionRate, anchorMovement };
}
