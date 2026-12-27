import { formatDate, formatDateTime } from "@/lib/format";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./BarcodeReferenceResults.tsx to keep that module under the source-size cap.
import { Container, FileText, FlaskConical, Layers, Package, Ship, Truck, User2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { InfoRow } from "./components/InfoRow";
import type { useBarcodeLookupModel } from "./useBarcodeLookupModel";
import { StatusBadge } from "@/components/StatusBadge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";
import { type LoadedOrderInfo } from "@/pages/barcodelookup/types";

export type BarcodeLookupModel = ReturnType<typeof useBarcodeLookupModel>;

export function LoadedOrderCard({ model }: { model: BarcodeLookupModel }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const order = model.referenceResult?.loadedOnOrder;
  if (!order) return null;
  return (
    <div className="rounded-xl border overflow-hidden" data-testid="card-loaded-on-order">
      <LoadedOrderHeading order={order} />
      <div className="px-4 py-4 grid grid-cols-2 md:grid-cols-3 gap-4">
        {order.containerNumber && (
          <div className="col-span-2 md:col-span-1">
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5 flex items-center gap-1">
              <Truck className="h-3 w-3" /> {t("barcodelookup.containerNo")}
            </p>
            <p className="font-mono font-bold text-base" data-testid="text-loaded-container">
              {order.containerNumber}
            </p>
          </div>
        )}
        {order.customerName && (
          <InfoRow
            label={t("barcodelookup.customer")}
            value={
              <span className="flex items-center gap-1">
                <User2 className="h-3.5 w-3.5 text-muted-foreground" />
                {order.customerName}
              </span>
            }
          />
        )}
        {order.invoiceNumber && (
          <InfoRow
            label={t("barcodelookup.invoiceNo")}
            value={
              <span className="flex items-center gap-1">
                <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="font-mono font-semibold">{order.invoiceNumber}</span>
              </span>
            }
          />
        )}
        <InfoRow label={t("barcodelookup.orderDate")} value={formatDate(order.orderDate, { placeholder: "N/A" })} />
        {order.shippingCompany && <InfoRow label={t("barcodelookup.shippingCompany")} value={order.shippingCompany} />}
        <InfoRow label={t("barcodelookup.totalBalesInOrder")} value={order.totalQtyBales.toLocaleString()} />
        <InfoRow label={t("barcodelookup.thisBaleWeight")} value={`${model.smartNum(order.baleWeight)} KG`} />
        {order.loadingStartedAt && (
          <InfoRow label={t("barcodelookup.loadingStarted")} value={formatDateTime(order.loadingStartedAt)} />
        )}
        {order.loadingFinalizedAt && (
          <InfoRow label={t("barcodelookup.loadingFinalized")} value={formatDateTime(order.loadingFinalizedAt)} />
        )}
        <InfoRow
          label={t("barcodelookup.destination")}
          value={<span className="whitespace-pre-wrap break-words">{order.destination?.trim() || "—"}</span>}
        />
        {order.canViewBookingInfo && (
          <InfoRow
            label={t("barcodelookup.bookingInfo")}
            value={<span className="whitespace-pre-wrap break-words">{order.bookingInfo?.trim() || "—"}</span>}
          />
        )}
        {order.scannedBy && (
          <InfoRow
            label={t("barcodelookup.scannedBy")}
            value={
              <span className="flex items-center gap-1">
                <User2 className="h-3.5 w-3.5 text-muted-foreground" />
                {order.scannedBy}
              </span>
            }
          />
        )}
        {order.containerNotes && (
          <div className="col-span-2 md:col-span-3">
            <InfoRow label={t("barcodelookup.notes")} value={order.containerNotes} />
          </div>
        )}
      </div>
    </div>
  );
}

function LoadedOrderHeading({ order }: { order: LoadedOrderInfo }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  return (
    <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20 flex-wrap">
      <Ship className="h-4 w-4 text-muted-foreground shrink-0" />
      <span className="font-semibold text-sm">{t("barcodelookup.loadedOntoOutboundContainer")}</span>
      <StatusBadge status={order.status} label={order.status.replace("_", " ")} showIcon={false} className="text-xs" />
    </div>
  );
}

export function SourceContainersCard({ model }: { model: BarcodeLookupModel }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const containers = model.referenceResult?.containers_used ?? [];
  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
        <Container className="h-4 w-4 text-muted-foreground" />
        <span className="font-semibold text-sm">
          {t("barcodelookup.sourceContainers", { count: containers.length })}
        </span>
      </div>
      <div className="px-4 py-4 space-y-3">
        {containers.map((container) => (
          <div key={container.id} className="rounded-lg border p-3" data-testid={`card-container-${container.id}`}>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="col-span-2 md:col-span-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5 flex items-center gap-1">
                  <Truck className="h-3 w-3" /> {t("barcodelookup.containerNo")}
                </p>
                <p className="font-mono font-bold text-base" data-testid={`text-container-number-${container.id}`}>
                  {container.containerNumber}
                </p>
              </div>
              {container.supplierName && <InfoRow label={t("barcodelookup.supplier")} value={container.supplierName} />}
              {container.origin && <InfoRow label={t("barcodelookup.origin")} value={container.origin} />}
              {container.arrivalDate && (
                <InfoRow label={t("barcodelookup.arrivalDate")} value={formatDate(container.arrivalDate)} />
              )}
              <div>
                <p className="text-sm text-muted-foreground">{uiLabel("status")}</p>
                <Badge variant="outline" className="text-xs">
                  {container.status}
                </Badge>
              </div>
              {container.weightKgUsed && (
                <InfoRow label={t("barcodelookup.kgUsed")} value={`${model.smartNum(container.weightKgUsed)} KG`} />
              )}
              {model.isAdmin && container.ratePerKg && (
                <InfoRow
                  label={t("barcodelookup.rateKg")}
                  value={`${container.currencyCode} ${model.smartNum(container.ratePerKg)}`}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MixBatchCard({ model }: { model: BarcodeLookupModel }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const displayAmount = useDisplayUsdFormatter();
  const batch = model.referenceResult?.mixBatch;
  if (!batch) return null;
  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
        <FlaskConical className="h-4 w-4 text-muted-foreground" />
        <span className="font-semibold text-sm">{t("barcodelookup.mixBatch")}</span>
      </div>
      <div className="px-4 py-4 grid grid-cols-2 md:grid-cols-3 gap-4">
        <InfoRow
          label={t("barcodelookup.batchCode")}
          value={<span className="font-mono font-semibold">{batch.batchCode}</span>}
        />
        {batch.batchNumber && <InfoRow label={t("barcodelookup.batchNumber")} value={batch.batchNumber} />}
        {batch.name && <InfoRow label={t("barcodelookup.name")} value={batch.name} />}
        {batch.batchDate && <InfoRow label={t("barcodelookup.batchDate")} value={formatDate(batch.batchDate)} />}
        <InfoRow label={t("barcodelookup.totalWeight")} value={`${model.smartNum(batch.totalWeightKg)} KG`} />
        {model.isAdmin && <InfoRow label={t("barcodelookup.costKg")} value={displayAmount(batch.costPerKg, 4)} />}
        <div>
          <p className="text-sm text-muted-foreground">{uiLabel("status")}</p>
          <Badge variant="outline" className="text-xs">
            {batch.status}
          </Badge>
        </div>
        {batch.operatorUser && <InfoRow label={t("barcodelookup.operator")} value={batch.operatorUser} />}
      </div>
    </div>
  );
}

export function PressingBatchCard({ model }: { model: BarcodeLookupModel }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const batch = model.referenceResult?.pressingBatch;
  if (!batch) return null;
  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
        <Layers className="h-4 w-4 text-muted-foreground" />
        <span className="font-semibold text-sm">{t("barcodelookup.pressingBatch")}</span>
      </div>
      <div className="px-4 py-4 grid grid-cols-2 md:grid-cols-3 gap-4">
        <InfoRow
          label={t("barcodelookup.batchId")}
          value={<span className="font-mono font-semibold">#{batch.id}</span>}
        />
        <div>
          <p className="text-sm text-muted-foreground">{uiLabel("status")}</p>
          <Badge variant="outline" className="text-xs">
            {batch.status}
          </Badge>
        </div>
        <InfoRow label={t("barcodelookup.expectedBaleCount")} value={batch.expectedCount} />
        {batch.finalizedAt && (
          <InfoRow label={t("barcodelookup.finalizedAt")} value={formatDateTime(batch.finalizedAt)} />
        )}
        {batch.notes && (
          <div className="col-span-2 md:col-span-3">
            <InfoRow label={t("barcodelookup.notes")} value={batch.notes} />
          </div>
        )}
      </div>
    </div>
  );
}

export function LinkedProductCard({ model }: { model: BarcodeLookupModel }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const product = model.referenceResult?.product;
  if (!product) return null;
  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
        <Package className="h-4 w-4 text-muted-foreground" />
        <span className="font-semibold text-sm">{t("barcodelookup.linkedProduct")}</span>
      </div>
      <div className="px-4 py-4 grid grid-cols-2 md:grid-cols-3 gap-4">
        <InfoRow
          label={t("barcodelookup.articleCode")}
          value={<span className="font-mono font-semibold">{product.articleCode || product.code}</span>}
        />
        <InfoRow label={t("barcodelookup.productName")} value={product.name} />
        <div>
          <p className="text-sm text-muted-foreground">{uiLabel("status")}</p>
          <Badge variant={product.active ? "default" : "secondary"} className="text-xs">
            {product.active ? t("barcodelookup.active") : t("barcodelookup.inactive")}
          </Badge>
        </div>
      </div>
    </div>
  );
}
