// Extracted from ./FactoryStockAllocationV5Table.tsx
import { Plus, Container, Pencil, X, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { STATUS_LABELS } from "./utils";
import { openAllocationQuantities } from "./openAllocationDetails";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import type { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { useFactoryStockAllocationV5Model } from "./useFactoryStockAllocationV5Model";
import type { ProformaDetail } from "@/pages/factory/factorystockallocationv5/types";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { ContainerDetail } from "@/pages/factory/factorystockallocationv5/types";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type AllocationModel = ReturnType<typeof useFactoryStockAllocationV5Model>;

export function FactoryStockAllocationV5ProformaRow({
  isFirstFocused,
  model,
  isFocused,
  proforma,
  recordChanges,
  setLocation,
  activeContainers,
}: {
  isFirstFocused: boolean;
  model: {
    model: ReturnType<typeof useFactoryStockAllocationV5Model>;
    mhd: ReturnType<typeof useFactoryMhdView>;
    recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
    setLocation: (to: string) => void;
    mhdRows: ReturnType<typeof useFactoryStockAllocationV5Model>["rows"];
  }["model"];
  isFocused: boolean;
  proforma: ProformaDetail;
  recordChanges: ExistingRecordChangeAccess;
  setLocation: (to: string) => void;
  activeContainers: ContainerDetail[];
}) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const openQuantities = openAllocationQuantities(activeContainers);
  return (
    <tr
      ref={
        isFirstFocused
          ? (el) => {
              model.firstMatchRef.current = el;
            }
          : undefined
      }
      className={cn("border-b", isFocused ? "bg-primary/10 ring-1 ring-inset ring-primary/30" : "bg-muted/30")}
    >
      <td colSpan={7} className="px-0 py-0">
        <div className="px-8 py-2">
          <div className="flex items-center gap-2 mb-1.5 text-xs flex-wrap">
            <span className={cn("font-semibold", isFocused && "text-primary")}>{proforma.proformaName}</span>
            <span className="text-muted-foreground">—</span>
            <span className="text-muted-foreground">{proforma.customerName}</span>
            <Badge variant="outline" className="text-[11px] h-4 px-1">
              {tNode("factory-sales.openContainers", { count: activeContainers.length })}
            </Badge>
            <span className="text-muted-foreground">
              {tNode("factory-sales.planned", { expected: openQuantities.expected })}
              <span className="font-semibold text-warning-soft-foreground ms-1">
                {tNode("factory-sales.remaining", { remaining: openQuantities.remaining })}
              </span>
            </span>
            {recordChanges.allowed && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-5 px-2 text-[11px]"
                  data-testid={`button-v5-add-containers-${proforma.proformaId}`}
                  onClick={() =>
                    model.openAddContainers(proforma.proformaId, proforma.proformaName, proforma.containerCount)
                  }
                >
                  <Plus className="h-2.5 w-2.5 me-1" />
                  {t("factory-sales.addContainers")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-5 px-2 text-[11px]"
                  data-testid={`button-v5-link-container-${proforma.proformaId}`}
                  onClick={() => {
                    model.setLinkSelected(new Set());
                    model.setLinkDialog({
                      proformaId: proforma.proformaId,
                      proformaName: proforma.proformaName,
                      proformaCustomerId: proforma.customerId ?? null,
                    });
                  }}
                >
                  <Link2 className="h-2.5 w-2.5 me-1" />
                  {t("factory-sales.linkExisting")}
                </Button>
                <EditProformaButton proforma={proforma} setLocation={setLocation} />
                {activeContainers.some((c) => c.status === "DRAFT" && c.loadedQty === 0) && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-5 px-2 text-[11px]"
                    data-testid={`button-v5-edit-draft-${proforma.proformaId}`}
                    onClick={voidAsync(() =>
                      model.openEditDraft(proforma.proformaId, proforma.proformaName, model.rows)
                    )}
                  >
                    <Pencil className="h-2.5 w-2.5 me-1" />
                    {t("factory-sales.editDraftQty")}
                  </Button>
                )}
              </>
            )}
          </div>

          {activeContainers.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {activeContainers.map((c) => (
                <OpenContainerChip key={c.orderId} c={c} model={model} recordChanges={recordChanges} />
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground italic">{t("factory-sales.noOpenContainers")}</p>
          )}
        </div>
      </td>
    </tr>
  );
}

function EditProformaButton({
  proforma,
  setLocation,
}: {
  proforma: ProformaDetail;
  setLocation: (to: string) => void;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-5 px-2 text-[11px]"
      data-testid={`button-v5-edit-proforma-${proforma.proformaId}`}
      onClick={() => setLocation(`/factory/stock-allocation-v5/proformas/${proforma.proformaId}/edit`)}
    >
      <Pencil className="h-2.5 w-2.5 me-1" />
      {t("factory-sales.editProforma")}
    </Button>
  );
}

function OpenContainerChip({
  c,
  model,
  recordChanges,
}: {
  c: ContainerDetail;
  model: AllocationModel;
  recordChanges: ExistingRecordChangeAccess;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div
      className="flex items-center gap-1.5 bg-background border rounded-md px-2 py-1 text-xs"
      data-testid={`detail-v5-container-${c.orderId}`}
    >
      <Container className="h-3 w-3 text-muted-foreground shrink-0" />
      <span className="font-medium">{c.containerName}</span>
      <Badge variant="outline" className="text-[11px] h-4 px-1">
        {STATUS_LABELS[c.status] ?? c.status}
      </Badge>
      <span className="text-muted-foreground tabular-nums">
        {c.loadedQty}/{c.expectedQty}
        {c.remainingQty > 0 && <span className="text-warning-soft-foreground ms-1">-{c.remainingQty}</span>}
        {c.remainingQty === 0 && c.expectedQty > 0 && <span className="text-success-soft-foreground ms-1">✓</span>}
      </span>
      {recordChanges.allowed && (c.status === "DRAFT" || c.status === "LOADING") && (
        <button
          type="button"
          title={t("factory-sales.cancel2", { containerName: String(c.containerName) })}
          data-testid={`button-v5-cancel-container-${c.orderId}`}
          onClick={() => {
            model.setCancelDialog({
              orderId: c.orderId,
              containerName: c.containerName,
              status: c.status as "DRAFT" | "LOADING",
            });
          }}
          className="ms-0.5 text-muted-foreground hover:text-destructive transition-colors"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
