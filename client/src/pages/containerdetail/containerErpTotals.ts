import type { useContainerDetailMutations } from "./useContainerDetailMutations";

type ContainerDetailData = NonNullable<ReturnType<typeof useContainerDetailMutations>["d"]["containerData"]>;

/**
 * The container's cost as the page shows it, computed live from the purchase
 * orders and charges because the stored container totals can be out of date.
 * Selling the container records this same cost.
 */
export function containerErpTotals(containerData: ContainerDetailData) {
  const { container, pos, charges } = containerData;
  const linked = !!containerData.linkedTrade;
  const itemsTotal = pos.reduce((sum: number, po) => sum + parseFloat(po.itemsTotal || "0"), 0);
  const chargesTotal = linked
    ? Number(container.chargesTotal ?? 0)
    : charges.reduce((sum: number, c) => sum + parseFloat(c.amount || "0"), 0);
  const grandTotal = linked ? Number(container.grandTotal ?? 0) : itemsTotal + chargesTotal;
  return { itemsTotal, chargesTotal, grandTotal };
}
