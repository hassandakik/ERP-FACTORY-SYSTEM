import { useQuery } from "@tanstack/react-query";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { allocateTransferChargeCosts, estimateTransferIssueValue } from "@shared/stockTransferChargeAllocation";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import { apiGet } from "@/lib/api/request";
import { companyDataKey } from "@/lib/frontendDataArchitecture";
import type { LocationData, LocationSummaryResponse } from "../stocktransferorder/types";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";

import { isTransferBaleUnit } from "./stockTransferCharges";

type Model = Pick<
  ReturnType<typeof useStockTransferOrderModel>,
  "selectedCompany" | "orderItems" | "destinationLocationId" | "editVoucherId" | "locations" | "hasDraft"
>;
const summaryPath = "/api/location-summary";

function buildPreview(snapshot: LocationSummaryResponse, model: Model, totalUsd: number) {
  const destinationId = model.destinationLocationId;
  if (!destinationId) return null;
  const stock = new Map(snapshot.stockGroups.flatMap((group) => group.items.map((item) => [item.id, item] as const)));
  const destination = new Map<number, LocationData>();
  const lines = [];
  for (const row of model.orderItems) {
    if (row.sourceLocationId === destinationId) return null;
    const locations = stock.get(row.stockItemId)?.locationData;
    const sourceValue = estimateTransferIssueValue(locations?.[row.sourceLocationId], row.quantity);
    if (sourceValue === null) return null;
    const opening = locations?.[destinationId];
    if (opening) destination.set(row.stockItemId, opening);
    lines.push({ itemId: row.stockItemId, sourceId: row.sourceLocationId, quantity: row.quantity, sourceValue });
  }
  return allocateTransferChargeCosts(lines, totalUsd.toFixed(2), destination);
}

const usd = (value: string, precision = 2) =>
  Number(value).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: precision,
  });

export function StockTransferChargeCostPreview({ model, totalUsd }: { model: Model; totalUsd: number | null }) {
  const { selectedCompany, orderItems, destinationLocationId, editVoucherId } = model;
  const fields = useErpCostFields();
  const maySeeCost =
    hasRolePermission(selectedCompany?.role, "company.privileged") &&
    !!fields &&
    !fields.includes("stock_rates") &&
    !fields.includes("voucher_amounts");
  const ids = [...new Set([...orderItems.map((row) => row.sourceLocationId), destinationLocationId])]
    .filter((id): id is number => id !== null)
    .sort((a, b) => a - b);
  const allLocationsKnown = ids.every((id) => model.locations.some((location) => location.id === id));
  const balesOnly = orderItems.every((row) => isTransferBaleUnit(row.uom));
  const canCalculate =
    maySeeCost &&
    !editVoucherId &&
    totalUsd !== null &&
    totalUsd > 0 &&
    !!destinationLocationId &&
    orderItems.length > 0 &&
    allLocationsKnown &&
    balesOnly &&
    !model.hasDraft;
  const snapshot = useQuery({
    queryKey: companyDataKey(summaryPath, selectedCompany?.id, "charged-order-cost-preview", ids.join(",")),
    queryFn: ({ signal }) =>
      apiGet<LocationSummaryResponse>(summaryPath, {
        query: { locationIds: ids.join(",") },
        cache: "no-store",
        signal,
      }),
    enabled: canCalculate,
    staleTime: 0,
  });
  if (!maySeeCost || editVoucherId || model.hasDraft) return null;
  if (!balesOnly) {
    return <p className="text-sm text-muted-foreground">Per-bale charges cannot be allocated to non-bale items.</p>;
  }
  if (!canCalculate || totalUsd === null) {
    return (
      <p className="text-sm text-muted-foreground">
        Add valid charges and select items and a destination to preview costs.
      </p>
    );
  }
  if (snapshot.isFetching || snapshot.isPending) return <p role="status">Loading current stock costs…</p>;
  const plan = snapshot.isSuccess && !snapshot.isPlaceholderData ? buildPreview(snapshot.data, model, totalUsd) : null;
  if (!plan)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Cost preview unavailable. Verify the source stock, quantities and destination before continuing.
      </p>
    );

  const byItem = new Map(orderItems.map((row) => [row.stockItemId, row.stockItemCode]));
  const byLine = new Map(
    orderItems.map((row) => [`${row.sourceLocationId}:${row.stockItemId}`, row.sourceLocationName])
  );
  const destinations = new Map(plan.destinations.map((row) => [row.itemId, row]));
  return (
    <section
      aria-label="Destination cost preview"
      data-testid="stock-transfer-destination-cost-preview"
      className="space-y-2 text-sm"
    >
      <h3 className="font-semibold">Destination cost preview</h3>
      <p className="text-muted-foreground">
        Current stock estimate. Source value {usd(plan.sourceValue)} + charges {usd(plan.chargeTotal)} = receipt value{" "}
        {usd(plan.receivedValue)}.
      </p>
      <ul className="divide-y rounded-md border">
        {plan.lines.map((row) => {
          const weightedRate = destinations.get(row.itemId)?.projectedRate;
          const key = `${row.sourceId}:${row.itemId}`;
          return (
            <li key={key} className="min-w-0 space-y-1 p-3">
              <p className="break-words font-medium">
                {byItem.get(row.itemId)} · {byLine.get(key)} · {row.quantity} units
              </p>
              <dl className="grid gap-2 tabular-nums sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt>Source per unit</dt>
                  <dd>{usd(row.sourceRate, 7)}</dd>
                </div>
                <div>
                  <dt>Allocated charge</dt>
                  <dd>{usd(row.chargeValue)}</dd>
                </div>
                <div>
                  <dt>Receipt per unit</dt>
                  <dd>{usd(row.receivedRate, 7)}</dd>
                </div>
                <div>
                  <dt>Destination average after receipt</dt>
                  <dd>{weightedRate ? usd(weightedRate, 7) : "Needs stock review"}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
