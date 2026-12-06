// Extracted from ./FactoryLocationInventoryProductTable.tsx
// The totals row under the regular and the wipers & garbage tables of Location Inventory.
import type { FactoryLocationInventoryModel } from "./FactoryLocationInventoryProductView";
import type { createFactoryLocationProductMetrics } from "./factorylocationinventory/productMetrics";

type Metrics = ReturnType<typeof createFactoryLocationProductMetrics>;

export interface SectionTotals {
  products: number;
  bales: number;
  kg: number;
  sellValue: number;
  prodValue: number;
}

export function SectionTotalRow({
  inventory,
  metrics,
  totals,
}: {
  inventory: FactoryLocationInventoryModel;
  metrics: Metrics;
  totals: SectionTotals;
}) {
  const proforma = inventory.proformaMode;
  return (
    <tr className="inventory-section-total border-t bg-muted/50 h-12 font-bold">
      {proforma && <td></td>}
      <td className="px-3" colSpan={metrics.col("category") ? 2 : 1}>
        Total ({totals.products} products)
      </td>
      <td className="text-right px-3 font-mono">{totals.bales.toLocaleString()}</td>
      {proforma && <td></td>}
      {proforma && <td></td>}
      {metrics.col("avg_kg") && (
        <td className="text-right px-3 font-mono">{proforma ? inventory.fmt(totals.kg) : ""}</td>
      )}
      <MoneyTotalCells inventory={inventory} metrics={metrics} totals={totals} />
      {metrics.col("total_kg") && <td className="text-right px-3 font-mono">{inventory.fmt(totals.kg)}</td>}
      {!proforma && metrics.col("actions") && <td></td>}
    </tr>
  );
}

function MoneyTotalCells({
  inventory,
  metrics,
  totals,
}: {
  inventory: FactoryLocationInventoryModel;
  metrics: Metrics;
  totals: SectionTotals;
}) {
  const showMoney = !inventory.hideSellingPrice;
  return (
    <>
      {showMoney && metrics.col("sell_price") && <td></td>}
      {showMoney && metrics.col("sell_value") && (
        <td className="text-right px-3 font-mono">{inventory.formatAmount(totals.sellValue)}</td>
      )}
      {showMoney && metrics.col("cost_price") && <td></td>}
      {showMoney && metrics.col("cost_value") && (
        <td className="text-right px-3 font-mono">{inventory.formatAmount(totals.prodValue)}</td>
      )}
    </>
  );
}
