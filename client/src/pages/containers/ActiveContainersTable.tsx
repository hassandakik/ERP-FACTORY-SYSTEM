import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Eye, Package, Plus, Check, X, Pencil, MapPin } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/StatusBadge";
import type { Container } from "@shared/schema";
import { getContainerOffloadingCost, getContainerTotalCost } from "./containerTotalCost";
import { EmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

interface ActiveContainersTableProps {
  containers: Array<
    Container & { linkedParentCompanyName?: string | null; linkedDestinationCompanyName?: string | null }
  >;
  allContainers: Array<
    Container & { linkedParentCompanyName?: string | null; linkedDestinationCompanyName?: string | null }
  >;
  propertiesMode?: boolean;
  hideContainerCosts: boolean;
  formatDisplayDate: (d: string) => string;
  formatAmount: (n: number) => string;
  editingNumberId: number | null;
  editingNumberValue: string;
  /** Omitted for roles that cannot change existing containers. */
  onEditNumberStart?: (id: number, number: string) => void;
  onEditNumberChange: (v: string) => void;
  onEditNumberSave: (id: number, containerNumber: string) => void;
  onEditNumberCancel: () => void;
  isEditNumberPending: boolean;
  getSupplierName: (id: number) => string;
}

export function ActiveContainersTable({
  containers,
  allContainers,
  propertiesMode = false,
  hideContainerCosts,
  formatDisplayDate,
  formatAmount,
  editingNumberId,
  editingNumberValue,
  onEditNumberStart,
  onEditNumberChange,
  onEditNumberSave,
  onEditNumberCancel,
  isEditNumberPending,
  getSupplierName,
}: ActiveContainersTableProps) {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  if (containers.length === 0) {
    return (
      <EmptyState
        icon={Package}
        title={t("containers.noContainersFound")}
        description={
          allContainers.length === 0 ? t("containers.importYourFirstPurchase") : t("containers.tryAdjustingYourSearch")
        }
        action={
          allContainers.length === 0 && !propertiesMode ? (
            <Link href="/po-import">
              <Button>
                <Plus className="w-4 h-4 me-2" />
                {t("containers.importPo")}
              </Button>
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-2">
      {containers.map((container) => {
        return (
          <div
            key={container.id}
            className="bg-card border rounded-xl p-4 flex flex-col gap-3 hover-elevate sm:flex-row sm:items-center sm:gap-4"
            data-testid={`row-container-${container.id}`}
          >
            <div className="flex w-full min-w-0 items-start gap-3 sm:flex-1 sm:items-center">
              <div className="shrink-0 w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Package className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  {editingNumberId === container.id ? (
                    <div className="flex max-w-full flex-wrap items-center gap-1">
                      <Input
                        className="h-9 w-full min-w-0 font-mono text-xs px-2 sm:w-36"
                        value={editingNumberValue}
                        onChange={(e) => onEditNumberChange(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") onEditNumberSave(container.id, editingNumberValue);
                          if (e.key === "Escape") onEditNumberCancel();
                        }}
                        autoFocus
                        data-testid={`input-container-number-${container.id}`}
                      />
                      <Button
                        aria-label={t("containers.save")}
                        size="icon"
                        variant="ghost"
                        onClick={() => onEditNumberSave(container.id, editingNumberValue)}
                        disabled={isEditNumberPending}
                        data-testid={`button-save-number-${container.id}`}
                        className="erp-mobile-touch-target"
                      >
                        <Check className="h-3 w-3" />
                      </Button>
                      <Button
                        aria-label={t("containers.cancel")}
                        size="icon"
                        variant="ghost"
                        onClick={onEditNumberCancel}
                        data-testid={`button-cancel-number-${container.id}`}
                        className="erp-mobile-touch-target"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  ) : (
                    <ContainerNumber container={container} onEditNumberStart={onEditNumberStart} />
                  )}
                  <StatusBadge
                    status={container.status}
                    label={container.status}
                    showIcon={false}
                    data-testid={`badge-status-${container.id}`}
                  />
                  {container.linkedDestinationCompanyName && (
                    <span
                      className="inline-flex max-w-full items-center gap-1 rounded-md bg-violet-500/10 px-2 py-0.5 text-xs font-medium text-violet-700 dark:text-violet-300"
                      title={t("containers.destination")}
                      data-testid={`text-container-destination-${container.id}`}
                    >
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{container.linkedDestinationCompanyName}</span>
                    </span>
                  )}
                </div>
                {container.linkedParentCompanyName ? (
                  <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mt-0.5">
                    {tNode("containers.linkedToParentCompany", {
                      linkedParentCompanyName: container.linkedParentCompanyName,
                    })}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground mt-0.5 wrap-break-word">
                    {getSupplierName(container.supplierId)}
                  </p>
                )}
              </div>
            </div>
            <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:shrink-0 sm:justify-end sm:gap-4">
              <div className="text-start sm:text-end">
                <p className="text-xs text-muted-foreground">{uiLabel("importDate")}</p>
                <p className="text-sm font-mono">{formatDisplayDate(container.importDate)}</p>
                {container.status === "OFFLOADED" && container.offloadDate && (
                  <div className="mt-1">
                    <p className="text-xs font-medium text-success-soft-foreground">{uiLabel("offloadedDate")}</p>
                    <p className="text-sm font-mono text-success-soft-foreground">
                      {formatDisplayDate(container.offloadDate)}
                    </p>
                  </div>
                )}
              </div>
              {!hideContainerCosts && (
                <div className="text-end">
                  <p className="text-xs text-muted-foreground">{uiLabel("totalCostLower")}</p>
                  <p className="text-sm font-mono font-semibold" data-testid={`text-container-cost-${container.id}`}>
                    {formatAmount(getContainerTotalCost(container))}
                  </p>
                  {getContainerOffloadingCost(container) !== 0 && (
                    <p className="text-xs text-muted-foreground">
                      {tNode("containers.inclOffloading", {
                        getContainerOffloadingCost: formatAmount(getContainerOffloadingCost(container)),
                      })}
                    </p>
                  )}
                </div>
              )}
              <Link
                href={`${propertiesMode ? "/properties" : ""}/containers/${container.id}`}
                className="w-full sm:w-auto"
              >
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={(e) => e.stopPropagation()}
                  data-testid={`button-view-${container.id}`}
                  data-remote-control-safe="true"
                  data-remote-control-action="view-container"
                >
                  <Eye className="h-4 w-4 me-1" />
                  {t("containers.view")}
                </Button>
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ContainerNumber({
  container,
  onEditNumberStart,
}: {
  container: ActiveContainersTableProps["containers"][number];
  onEditNumberStart: ActiveContainersTableProps["onEditNumberStart"];
}) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <div className="flex min-w-0 items-center gap-1 group">
      <span className="truncate font-mono font-semibold text-sm">{container.containerNumber}</span>
      {onEditNumberStart && (
        <Button
          aria-label={t("containers.edit")}
          size="icon"
          variant="ghost"
          className="erp-mobile-touch-target opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity"
          onClick={(e) => {
            e.stopPropagation();
            onEditNumberStart(container.id, container.containerNumber);
          }}
          data-testid={`button-edit-number-${container.id}`}
        >
          <Pencil className="h-3 w-3" />
        </Button>
      )}
    </div>
  );
}
