/** Sale classification for the historical sales-cost repair dry run. */
import Decimal from "decimal.js";

import {
  repairQuantity,
  repairRate,
  type HistoricalSalesRepairMovement,
  type HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  RepairCheck,
  SaleRow,
  beforeCutoff,
  d,
  iso,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import {
  CanonicalSaleEvidence,
  compareMovementMutationAscending,
  movementMutationTime,
  originalProposalForSale,
  proposalFromRecordedRate,
} from "./historicalSalesCostRepairEvidence";
import { markAmbiguousTimestampTies } from "./historicalSalesCostRepairRecovery";
import { buildCanonicalSalesReplay } from "./buildCanonicalSalesReplay";

/** Builds direct canonical proposals and the canonical replay inputs, and separates the legacy sales the repair must re-cost. */
export function classifyCompanySales({
  companyId,
  sales,
  canonicalStart,
  canonical,
  checks,
  canonicalSaleEvidence,
  canonicalSaleKeys,
  legacyMovements,
}: {
  companyId: number;
  sales: SaleRow[];
  canonicalStart: Date | null;
  canonical: HistoricalSalesRepairMovement[];
  checks: RepairCheck[];
  canonicalSaleEvidence: Map<string, CanonicalSaleEvidence>;
  canonicalSaleKeys: Set<string>;
  legacyMovements: HistoricalSalesRepairMovement[];
}): {
  directCanonicalProposals: Map<number, HistoricalSalesRepairProposal>;
  canonicalForReplay: HistoricalSalesRepairMovement[];
  normalizedCanonicalPosReplay: HistoricalSalesRepairMovement[];
  legacySales: SaleRow[];
} {
  const canonicalSalesReplay = buildCanonicalSalesReplay(sales, canonicalSaleEvidence, checks, companyId, canonical);
  const { directCanonicalProposals, saleQuantityByEvidenceKey, canonicalForReplay, normalizedCanonicalPosReplay } =
    canonicalSalesReplay;
  const normalizePosEvidence = () => {
    for (const [key, evidence] of canonicalSaleEvidence) {
      const posMovements = evidence.movements.filter((movement) => movement.sourceType === "pos-sale");
      if (posMovements.length === 0) continue;

      const expectedQuantity = saleQuantityByEvidenceKey.get(key);
      if (!expectedQuantity) {
        // The sale no longer exists. Its edit/delete lifecycle has a normalized
        // net stock effect of zero.
        continue;
      }

      const latestPosMutationAt = Math.max(...posMovements.map(movementMutationTime));
      const latestNegative = posMovements
        .filter(
          (movement) =>
            movementMutationTime(movement) === latestPosMutationAt &&
            d(movement.quantityDelta).lt(0) &&
            movement.unitCost !== null &&
            movement.unitCost !== undefined
        )
        .sort(compareMovementMutationAscending);

      let weightedQuantity = new Decimal(0);
      let weightedValue = new Decimal(0);
      for (const movement of latestNegative) {
        const quantity = d(movement.quantityDelta).abs();
        weightedQuantity = weightedQuantity.plus(quantity);
        weightedValue = weightedValue.plus(quantity.times(d(movement.unitCost)));
      }

      if (latestNegative.length === 0 || !weightedQuantity.gt(0)) {
        // Without a latest priced issue, do not normalize this lifecycle.
        normalizedCanonicalPosReplay.push(...posMovements);
        continue;
      }

      const anchor = latestNegative[latestNegative.length - 1];
      normalizedCanonicalPosReplay.push({
        ...anchor,
        quantityDelta: repairQuantity(expectedQuantity.negated()).toFixed(3),
        unitCost: repairRate(weightedValue.dividedBy(weightedQuantity)).toFixed(2),
        sourceType: "pos-sale-normalized",
        sourceId: key.split(":")[0],
      });
    }
  };
  normalizePosEvidence();

  const legacySales: SaleRow[] = [];
  for (const sale of sales) {
    if (!sale.location_id) {
      checks.push({
        companyId,
        locationId: null,
        stockItemId: Number(sale.stock_item_id),
        code: "SALE_LOCATION_MISSING",
        status: "block",
        detail: `Sales item ${sale.sales_item_id} / voucher ${sale.voucher_id} has no location`,
      });
      continue;
    }

    const saleEvidenceKey = `${sale.voucher_id}:${sale.location_id}:${sale.stock_item_id}`;
    const canonicalEvidence = canonicalSaleEvidence.get(saleEvidenceKey);
    if (canonicalEvidence) {
      recordCanonicalSale({ canonicalEvidence, checks, companyId, sale, directCanonicalProposals });
      continue;
    }
    if (!beforeCutoff(sale.created_at, canonicalStart)) {
      checks.push({
        companyId,
        locationId: Number(sale.location_id),
        stockItemId: Number(sale.stock_item_id),
        code: "CANONICAL_SALE_EVIDENCE_MISSING",
        status: "block",
        detail: `Sale item ${sale.sales_item_id} is after canonical cutover but has no canonical sale issue evidence`,
      });
      continue;
    }

    legacySales.push(sale);
    legacyMovements.push({
      movementId: `sale-marker:${sale.sales_item_id}`,
      companyId,
      locationId: Number(sale.location_id),
      stockItemId: Number(sale.stock_item_id),
      occurredAt: iso(sale.created_at),
      sequence: Number(sale.sales_item_id) * 10 + 5,
      quantityDelta: repairQuantity(d(sale.quantity).negated()).toFixed(3),
      unitCost: null,
      sourceType: "legacy-sale",
      sourceId: String(sale.voucher_id),
      evidence: "legacy",
      sale: {
        salesItemId: Number(sale.sales_item_id),
        voucherId: Number(sale.voucher_id),
        quantity: sale.quantity,
        totalSales: sale.total_sales,
        originalCostPrice: sale.cost_price,
        originalTotalCost: sale.total_cost,
        originalProfit: sale.profit,
      },
    });
  }

  checks.push(...markAmbiguousTimestampTies(companyId, legacyMovements, sales, canonicalStart, canonicalSaleKeys));
  return { directCanonicalProposals, canonicalForReplay, normalizedCanonicalPosReplay, legacySales };
}

function recordCanonicalSale({
  canonicalEvidence,
  checks,
  companyId,
  sale,
  directCanonicalProposals,
}: {
  canonicalEvidence: CanonicalSaleEvidence;
  checks: RepairCheck[];
  companyId: number;
  sale: SaleRow;
  directCanonicalProposals: Map<number, HistoricalSalesRepairProposal>;
}) {
  if (canonicalEvidence.latestNegativeRate !== null) {
    // A canonical sale's cost is a quantity-weighted mean of its own
    // journaled live rates, so it can never leave their range.
    const recordedRates = [...canonicalEvidence.latestNegativeRates].map((rate) => d(rate));
    if (
      recordedRates.length > 0 &&
      (canonicalEvidence.latestNegativeRate.lt(Decimal.min(...recordedRates)) ||
        canonicalEvidence.latestNegativeRate.gt(Decimal.max(...recordedRates)))
    ) {
      checks.push({
        companyId,
        locationId: Number(sale.location_id),
        stockItemId: Number(sale.stock_item_id),
        salesItemId: Number(sale.sales_item_id),
        code: "CANONICAL_SALE_RATE_OUTSIDE_RECORDED",
        status: "block",
        expected: [...canonicalEvidence.latestNegativeRates].sort().join(","),
        actual: canonicalEvidence.latestNegativeRate.toFixed(2),
        detail: `Sales item ${sale.sales_item_id} proposed rate is outside the voucher's journaled live rates`,
      });
    }
    const evidenceMovement =
      canonicalEvidence.latestNegativeMovements[canonicalEvidence.latestNegativeMovements.length - 1] ??
      canonicalEvidence.movements[canonicalEvidence.movements.length - 1];
    directCanonicalProposals.set(
      Number(sale.sales_item_id),
      proposalFromRecordedRate(
        companyId,
        sale,
        canonicalEvidence.latestNegativeRate,
        evidenceMovement.sourceType,
        evidenceMovement.sourceId,
        "canonical"
      )
    );
  } else {
    directCanonicalProposals.set(Number(sale.sales_item_id), originalProposalForSale(companyId, sale));
  }
}
