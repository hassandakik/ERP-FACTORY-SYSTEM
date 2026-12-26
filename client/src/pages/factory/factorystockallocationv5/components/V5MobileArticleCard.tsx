// Extracted from ./FactoryStockAllocationV5MobileList.tsx
import { AlertTriangle, ChevronDown, ChevronRight, Container, Link2, Pencil, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { STATUS_LABELS } from "../utils";
import { openAllocationContainers, openAllocationQuantities } from "../openAllocationDetails";
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryStockAllocationV5Model>;
type Row = Model["rows"][number];
type Proforma = Row["proformaDetails"][number];
type OpenContainer = ReturnType<typeof openAllocationContainers>[number];

export interface V5MobileCardActions {
  model: Model;
  canChange: boolean;
  navigate: (to: string) => void;
}

function balanceTone(value: number) {
  if (value < 0) return "bg-destructive/10 text-destructive ring-destructive/30";
  if (value === 0) return "bg-muted text-muted-foreground ring-border";
  return "bg-success-soft text-success-soft-foreground ring-green-500/30";
}

function V5MobileCardHeader({ row, isShortage }: { row: Row; isShortage: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          {isShortage && <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />}
          <span className="wrap-break-word text-sm font-semibold">{row.productName}</span>
        </div>
        <div className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">{row.articleCode}</div>
        {row.categoryName && <div className="mt-0.5 text-[11px] text-muted-foreground">{row.categoryName}</div>}
      </div>
      <span
        className={cn(
          "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold font-mono tabular-nums ring-1",
          balanceTone(row.freeToPromise)
        )}
        data-testid={`text-v5-mobile-balance-${row.articleCode}`}
      >
        {row.freeToPromise > 0 ? `+${row.freeToPromise}` : row.freeToPromise}
      </span>
    </div>
  );
}

function V5MobileStat({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="rounded-lg bg-muted/40 p-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 font-mono font-semibold", className)}>{value}</div>
    </div>
  );
}

function V5MobileStats({ row, isShortage }: { row: Row; isShortage: boolean }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 text-xs">
      <V5MobileStat
        label={t("factory-sales.stockAvailable")}
        value={row.stockAvailable}
        className="text-success-soft-foreground"
      />
      <V5MobileStat
        label={t("factory-sales.expectedToLoad")}
        value={row.expectedToLoad}
        className="text-warning-soft-foreground"
      />
      <V5MobileStat
        label={t("factory-sales.totalLoaded")}
        value={row.totalLoaded}
        className="text-blue-600 dark:text-blue-400"
      />
      <V5MobileStat
        label={t("factory-sales.availableBalance")}
        value={row.freeToPromise}
        className={cn(isShortage && "text-destructive")}
      />
    </div>
  );
}

function V5MobileProformaActions({
  proforma,
  activeContainers,
  actions,
}: {
  proforma: Proforma;
  activeContainers: OpenContainer[];
  actions: V5MobileCardActions;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { model, navigate } = actions;
  const hasEditableDraft = activeContainers.some(
    (container) => container.status === "DRAFT" && container.loadedQty === 0
  );
  const linkExisting = () => {
    model.setLinkSelected(new Set());
    model.setLinkDialog({
      proformaId: proforma.proformaId,
      proformaName: proforma.proformaName,
      proformaCustomerId: proforma.customerId ?? null,
    });
  };
  return (
    <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
      <Button
        size="sm"
        variant="outline"
        data-testid={`button-v5-mobile-add-containers-${proforma.proformaId}`}
        onClick={() => model.openAddContainers(proforma.proformaId, proforma.proformaName, proforma.containerCount)}
      >
        <Plus className="h-3.5 w-3.5 me-1" />
        {t("factory-sales.addContainers")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        data-testid={`button-v5-mobile-link-container-${proforma.proformaId}`}
        onClick={linkExisting}
      >
        <Link2 className="h-3.5 w-3.5 me-1" />
        {t("factory-sales.linkExisting")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        data-testid={`button-v5-mobile-edit-proforma-${proforma.proformaId}`}
        onClick={() => navigate(`/factory/stock-allocation-v5/proformas/${proforma.proformaId}/edit`)}
      >
        <Pencil className="h-3.5 w-3.5 me-1" />
        {t("factory-sales.editProforma")}
      </Button>
      {hasEditableDraft && (
        <Button
          size="sm"
          variant="outline"
          data-testid={`button-v5-mobile-edit-draft-${proforma.proformaId}`}
          onClick={voidAsync(() => model.openEditDraft(proforma.proformaId, proforma.proformaName, model.rows))}
        >
          <Pencil className="h-3.5 w-3.5 me-1" />
          {t("factory-sales.editDraftQty")}
        </Button>
      )}
    </div>
  );
}

function V5MobileContainerProgress({ container }: { container: OpenContainer }) {
  return (
    <span className="tabular-nums">
      {container.loadedQty}/{container.expectedQty}
      {container.remainingQty > 0 && (
        <span className="ms-1 text-warning-soft-foreground">-{container.remainingQty}</span>
      )}
      {container.remainingQty === 0 && container.expectedQty > 0 && (
        <span className="ms-1 text-success-soft-foreground">✓</span>
      )}
    </span>
  );
}

function V5MobileContainerRow({ container, actions }: { container: OpenContainer; actions: V5MobileCardActions }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const cancellable = actions.canChange && (container.status === "DRAFT" || container.status === "LOADING");
  return (
    <div
      className="flex min-w-0 items-center gap-2 rounded-md border bg-background px-2 py-2 text-xs"
      data-testid={`detail-v5-mobile-container-${container.orderId}`}
    >
      <Container className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{container.containerName}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <Badge variant="outline" className="h-4 px-1 text-[11px]">
            {STATUS_LABELS[container.status] ?? container.status}
          </Badge>
          <V5MobileContainerProgress container={container} />
        </div>
      </div>
      {cancellable && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 text-muted-foreground hover:text-destructive"
          title={t("factory-sales.cancel2", { containerName: String(container.containerName) })}
          aria-label={t("factory-sales.cancel2", { containerName: String(container.containerName) })}
          data-testid={`button-v5-mobile-cancel-container-${container.orderId}`}
          onClick={() => {
            actions.model.setCancelDialog({
              orderId: container.orderId,
              containerName: container.containerName,
              status: container.status as "DRAFT" | "LOADING",
            });
          }}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

function V5MobileProformaDetail({ proforma, actions }: { proforma: Proforma; actions: V5MobileCardActions }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const activeContainers = openAllocationContainers(proforma);
  const openQuantities = openAllocationQuantities(activeContainers);
  const isFocused = actions.model.focusProformaId === proforma.proformaId;
  return (
    <div
      className={cn("space-y-2 rounded-lg border p-2.5", isFocused && "border-primary bg-primary/5")}
      data-testid={`detail-v5-mobile-proforma-${proforma.proformaId}`}
    >
      <div className="min-w-0">
        <div className={cn("wrap-break-word text-xs font-semibold", isFocused && "text-primary")}>
          {proforma.proformaName}
        </div>
        <div className="mt-0.5 wrap-break-word text-[11px] text-muted-foreground">{proforma.customerName}</div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          {tNode("factory-sales.openPlannedRemaining", {
            count: activeContainers.length,
            expected: openQuantities.expected,
            remaining: openQuantities.remaining,
          })}
        </div>
      </div>
      {actions.canChange && (
        <V5MobileProformaActions proforma={proforma} activeContainers={activeContainers} actions={actions} />
      )}
      {activeContainers.length > 0 ? (
        <div className="space-y-2">
          {activeContainers.map((container) => (
            <V5MobileContainerRow key={container.orderId} container={container} actions={actions} />
          ))}
        </div>
      ) : (
        <p className="text-[11px] italic text-muted-foreground">{t("factory-sales.noOpenContainers")}</p>
      )}
    </div>
  );
}

/** One article on the V5 phone layout, with its proforma and container detail when expanded. */
export function V5MobileArticleCard({
  row,
  visibleProformas,
  actions,
}: {
  row: Row;
  visibleProformas: Proforma[];
  actions: V5MobileCardActions;
}) {
  const { tNode } = useModuleTranslation(factorySalesCatalog);
  const isExpanded = actions.model.expandedRows.has(row.articleCode);
  const isShortage = row.freeToPromise < 0;
  return (
    <Card
      className={cn("overflow-hidden", isShortage && "border-destructive/40")}
      data-testid={`card-v5-mobile-${row.articleCode}`}
    >
      <CardContent className="space-y-3 p-3">
        <V5MobileCardHeader row={row} isShortage={isShortage} />
        <V5MobileStats row={row} isShortage={isShortage} />
        {visibleProformas.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-between"
            onClick={() => actions.model.toggleRow(row.articleCode)}
            data-testid={`button-v5-mobile-expand-${row.articleCode}`}
          >
            <span>{tNode("factory-sales.proformas", { count: visibleProformas.length })}</span>
            {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
          </Button>
        )}
        {isExpanded && (
          <div className="space-y-3 border-t pt-3">
            {visibleProformas.map((proforma) => (
              <V5MobileProformaDetail
                key={`mobile-${row.articleCode}-p${proforma.proformaId}`}
                proforma={proforma}
                actions={actions}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
