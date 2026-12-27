import { formatDatePattern } from "@/lib/format/dates";
import type { Proforma } from "./supplierProformaLineModel";
import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./SupplierProformas.tsx to keep that module under the source-size cap.
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Pencil, Star, Trash2 } from "lucide-react";
import { toIsoLocalDate } from "@/lib/format";
import { useSupplierProformasState } from "./useSupplierProformasState";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { activationProps } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProformasCatalog } from "@/i18n/catalog/supplier-proformas";
export { SupplierProformasDialogSection } from "./SupplierProformasDialogSection";

/** Opens the proforma's name for editing. */
function RenameProformaButton({
  startRename,
  p,
}: {
  startRename: (e: React.MouseEvent, p: Proforma) => void;
  p: Proforma;
}) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={(e) => startRename(e, p)}
      data-testid={`button-rename-proforma-${p.id}`}
      title={t("supplier-proformas.rename")}
    >
      <Pencil className="h-3 w-3 text-muted-foreground" />
    </Button>
  );
}

/** Where the proforma goes and the day it was made. */
function ProformaCaption({ destination, createdAt }: { destination: string; createdAt: Proforma["createdAt"] }) {
  return (
    <div className="text-xs text-muted-foreground">
      {destination} · {formatDatePattern(new Date(createdAt), "MMM d, yyyy")}
    </div>
  );
}

export function SupplierProformasSection({
  isError,
  refetch,
  commitRename,
  deleteMutation,
  destinationLabel,
  destinations,
  filterDestinationId,
  ownerCompanyId,
  proformas,
  recordChanges,
  renameInputRef,
  renameValue,
  renamingId,
  selectedProformaId,
  setFilterDestinationId,
  setPendingDelete,
  setRenameValue,
  setSelectedProformaId,
  starMutation,
  startRename,
}: Pick<
  ReturnType<typeof useSupplierProformasState>,
  | "commitRename"
  | "deleteMutation"
  | "destinationLabel"
  | "destinations"
  | "filterDestinationId"
  | "ownerCompanyId"
  | "proformas"
  | "recordChanges"
  | "renameInputRef"
  | "renameValue"
  | "renamingId"
  | "selectedProformaId"
  | "setFilterDestinationId"
  | "setPendingDelete"
  | "setRenameValue"
  | "setSelectedProformaId"
  | "starMutation"
  | "startRename"
  | "isError"
  | "refetch"
>) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  const { menus, shownProformas, filtersHidden, unmatched } = useProformaListFilters({
    proformas,
    filterDestinationId,
    ownerCompanyId,
    destinationLabel,
    renamingId,
  });
  return (
    <div>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("supplier-proformas.proformas")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {isError && !proformas ? (
            <ErrorState onAction={() => void refetch()} actionLabel={t("supplier-proformas.tryAgain")} />
          ) : (
            (!proformas || proformas.length === 0) && (
              <EmptyState title={t("supplier-proformas.noProformasYetCreate")} />
            )
          )}
          <div className="mb-3">
            <Select value={filterDestinationId} onValueChange={setFilterDestinationId}>
              <SelectTrigger
                aria-label={t("supplier-proformas.destinationCompany2")}
                data-testid="filter-proforma-company"
              >
                <SelectValue placeholder={t("supplier-proformas.destinationCompany2")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("supplier-proformas.allDestinations")}</SelectItem>
                {destinations.map((company) => (
                  <SelectItem key={company.id} value={String(company.id)}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <ProformaListFilterBar menus={menus} hidden={filtersHidden} unmatched={unmatched} />
          {shownProformas.map((p) => (
            <div
              key={p.id}
              className={`flex items-center justify-between gap-2 p-2 rounded-md cursor-pointer ${selectedProformaId === p.id ? "bg-accent" : "hover-elevate"}`}
              {...activationProps(() => setSelectedProformaId(p.id), { role: null })}
              data-testid={`row-proforma-${p.id}`}
            >
              <StopRowActivation className="min-w-0 flex-1" enabled={renamingId === p.id}>
                {renamingId === p.id ? (
                  <Input
                    ref={renameInputRef}
                    aria-label={t("supplier-proformas.rename")}
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => commitRename(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitRename(p.id);
                      }
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="h-7 text-sm px-2 py-0"
                    data-testid={`input-rename-proforma-${p.id}`}
                  />
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      {p.isStarred && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />}
                      <span className="text-sm font-medium truncate">{p.reference}</span>
                    </div>
                    <ProformaCaption destination={destinationLabel(p.destinationCompanyId)} createdAt={p.createdAt} />
                  </>
                )}
              </StopRowActivation>
              {recordChanges.allowed && renamingId !== p.id && <RenameProformaButton startRename={startRename} p={p} />}
              {recordChanges.allowed && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    starMutation.mutate(p.id);
                  }}
                  disabled={starMutation.isPending}
                  data-testid={`button-star-proforma-${p.id}`}
                  title={
                    p.isStarred ? t("supplier-proformas.removeDefaultForThis") : t("supplier-proformas.useAsDefaultFor")
                  }
                >
                  <Star
                    className={`h-3.5 w-3.5 ${p.isStarred ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`}
                  />
                </Button>
              )}
              {recordChanges.allowed && (
                <Button
                  aria-label={t("supplier-proformas.delete")}
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingDelete(() => () => deleteMutation.mutate(p.id));
                  }}
                  disabled={deleteMutation.isPending}
                  data-testid={`button-delete-proforma-${p.id}`}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

type ProformaListRow = NonNullable<ReturnType<typeof useSupplierProformasState>["proformas"]>[number];

// The destination picker narrows first; column filters are display-only and pause while a proforma is renamed.
function useProformaListFilters({
  proformas,
  filterDestinationId,
  ownerCompanyId,
  destinationLabel,
  renamingId,
}: Pick<
  ReturnType<typeof useSupplierProformasState>,
  "proformas" | "filterDestinationId" | "ownerCompanyId" | "destinationLabel" | "renamingId"
>) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  const destinationOf = (proforma: ProformaListRow) => proforma.destinationCompanyId ?? ownerCompanyId;
  const destinationRows = (proformas ?? [])
    .filter((proforma) => filterDestinationId === "all" || String(destinationOf(proforma)) === filterDestinationId)
    .sort((a, b) => (destinationOf(a) ?? 0) - (destinationOf(b) ?? 0));
  const menus = useStockReportColumnMenus(
    destinationRows,
    [
      {
        id: "reference",
        label: t("supplier-proformas.reference2"),
        kind: "text",
        value: (proforma) => proforma.reference,
      },
      {
        id: "destination",
        label: t("supplier-proformas.destination"),
        kind: "text",
        value: (proforma) => destinationLabel(proforma.destinationCompanyId),
      },
      {
        id: "created",
        label: t("supplier-proformas.created"),
        kind: "date",
        value: (proforma) => toIsoLocalDate(new Date(proforma.createdAt)),
      },
      {
        id: "default",
        label: t("supplier-proformas.default"),
        kind: "text",
        value: (proforma) =>
          proforma.isStarred ? t("supplier-proformas.default") : t("supplier-proformas.notDefault"),
      },
    ],
    JSON.stringify([proformas?.[0]?.supplierId, ownerCompanyId, filterDestinationId, renamingId]),
    "supplier-proforma-list"
  );
  const shownProformas = renamingId !== null ? destinationRows : menus.filteredRows;
  const filtersHidden = !proformas || renamingId !== null;
  return { menus, shownProformas, filtersHidden, unmatched: destinationRows.length > 0 && shownProformas.length === 0 };
}

function ProformaListFilterBar({
  menus,
  hidden,
  unmatched,
}: {
  menus: ReturnType<typeof useStockReportColumnMenus<ProformaListRow>>;
  hidden: boolean;
  unmatched: boolean;
}) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  if (hidden) return null;
  return (
    <>
      <StockReportColumnControls menus={menus} allSurfaces />
      {unmatched && <EmptyState title={t("supplier-proformas.noProformasMatchThe")} />}
    </>
  );
}
