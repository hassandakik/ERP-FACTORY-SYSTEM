import { useStockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import { useQuery } from "@tanstack/react-query";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { allocateTransferChargeCosts, estimateTransferIssueValue } from "@shared/stockTransferChargeAllocation";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import { formatUsd } from "@/lib/moneyDisplay";
import { API } from "@/lib/api/endpoints";
import { apiGet } from "@/lib/api/request";
import { companyDataKey } from "@/lib/frontendDataArchitecture";
import type { LocationData, LocationSummaryResponse } from "../stocktransferorder/types";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";

import { isTransferBaleUnit } from "./stockTransferCharges";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

type Model = Pick<
  ReturnType<typeof useStockTransferOrderModel>,
  "selectedCompany" | "orderItems" | "destinationLocationId" | "editVoucherId" | "locations" | "hasDraft"
>;
const summaryPath = API.locations.summary.path;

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

export function StockTransferChargeCostPreview({ model, totalUsd }: { model: Model; totalUsd: number | null }) {
  const t = useStockTransferChargeText();
  const fields = useErpCostFields();
  const maySeeCost =
    hasRolePermission(model.selectedCompany?.role, "company.privileged") &&
    !!fields &&
    !fields.includes("stock_rates") &&
    !fields.includes("voucher_amounts");
  if (!maySeeCost || model.editVoucherId || model.hasDraft) return null;
  if (!model.orderItems.every((row) => isTransferBaleUnit(row.uom))) {
    return <p className="text-sm text-muted-foreground">{t("balesOnly")}</p>;
  }
  const scope = costPreviewScope(model, totalUsd);
  if (!scope) return <p className="text-sm text-muted-foreground">{t("needInputs")}</p>;
  return <LiveTransferCostPreview model={model} scope={scope} />;
}

type PreviewScope = { totalUsd: number; locationIds: string };

function costPreviewScope(model: Model, totalUsd: number | null): PreviewScope | null {
  const { destinationLocationId, orderItems, locations } = model;
  if (!destinationLocationId || !orderItems.length || totalUsd === null || !(totalUsd > 0)) return null;
  const ids = [...new Set([...orderItems.map((row) => row.sourceLocationId), destinationLocationId])].sort(
    (a, b) => a - b
  );
  if (!ids.every((id) => locations.some((location) => location.id === id))) return null;
  return { locationIds: ids.join(","), totalUsd };
}

function LiveTransferCostPreview({ model, scope }: { model: Model; scope: PreviewScope }) {
  const t = useStockTransferChargeText();
  const snapshot = useQuery({
    queryKey: companyDataKey(summaryPath, model.selectedCompany?.id, "charged-order-cost-preview", scope.locationIds),
    queryFn: ({ signal }) =>
      apiGet<LocationSummaryResponse>(summaryPath, {
        query: { locationIds: scope.locationIds },
        cache: "no-store",
        signal,
      }),
    staleTime: 0,
  });
  if (snapshot.isFetching || snapshot.isPending) return <p role="status">{t("loadingCosts")}</p>;
  const plan =
    snapshot.isSuccess && !snapshot.isPlaceholderData ? buildPreview(snapshot.data, model, scope.totalUsd) : null;
  if (plan) return <TransferCostBreakdown plan={plan} orderItems={model.orderItems} />;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {t("previewUnavailable")}
    </p>
  );
}

function TransferCostBreakdown({
  plan,
  orderItems,
}: {
  plan: NonNullable<ReturnType<typeof buildPreview>>;
  orderItems: Model["orderItems"];
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(stockTransferOrderCatalog);
  const t = useStockTransferChargeText();
  const byItem = new Map(orderItems.map((row) => [row.stockItemId, row.stockItemCode]));
  const byLine = new Map(
    orderItems.map((row) => [`${row.sourceLocationId}:${row.stockItemId}`, row.sourceLocationName])
  );
  const destinations = new Map(plan.destinations.map((row) => [row.itemId, row]));
  return (
    <section
      aria-label={t("preview")}
      data-testid="stock-transfer-destination-cost-preview"
      className="space-y-2 text-sm"
    >
      <h3 className="font-semibold">{t("preview")}</h3>
      <p className="text-muted-foreground">
        {mtNode("stock-transfer-order.currentStockEstimateSource", {
          sourceValue: formatUsd(plan.sourceValue),
          chargeTotal: formatUsd(plan.chargeTotal),
          receivedValue: formatUsd(plan.receivedValue),
        })}
      </p>
      <ul className="divide-y rounded-md border">
        {plan.lines.map((row) => {
          const weightedRate = destinations.get(row.itemId)?.projectedRate;
          const key = `${row.sourceId}:${row.itemId}`;
          return (
            <li key={key} className="min-w-0 space-y-1 p-3">
              <p className="break-words font-medium">
                {mtNode("stock-transfer-order.units", {
                  byItem: byItem.get(row.itemId),
                  byLine: byLine.get(key),
                  quantity: row.quantity,
                })}
              </p>
              <dl className="grid gap-2 tabular-nums sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt>{t("sourceUnit")}</dt>
                  <dd>{formatUsd(row.sourceRate, 2, 7)}</dd>
                </div>
                <div>
                  <dt>{t("chargeUnit")}</dt>
                  <dd>{formatUsd(row.chargeValue)}</dd>
                </div>
                <div>
                  <dt>{t("receiptUnit")}</dt>
                  <dd>{formatUsd(row.receivedRate, 2, 7)}</dd>
                </div>
                <div>
                  <dt>{t("destinationAverage")}</dt>
                  <dd>{weightedRate ? formatUsd(weightedRate, 2, 7) : mt("stock-transfer-order.needsStockReview")}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
