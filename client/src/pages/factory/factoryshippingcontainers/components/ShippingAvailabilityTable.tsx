import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import type { AvailRow } from "@/pages/factory/factoryshippingcontainers/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { availabilityColumns, archivedAvailabilityColumns } from "../shippingColumnRules";
/**
 * ShippingAvailabilityTable — extracted sub-component.
 *
 * Extracted from FactoryShippingContainers.tsx during the Phase 4 god-file split.
 */
import { Button } from "@/components/ui/button";
import { ActionsHead } from "./ActionsHead";
import { DataTable } from "@/components/ui/data-table";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronDown, ChevronRight, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useShippingAvailabilityTableState } from "./useShippingAvailabilityTableState";
import { ShippingAvailabilityTableContent } from "./ShippingAvailabilityTableContent";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

const deleteArchivedButton = (id: number) => ({
  "aria-label": factoryLoadingText("factory-loading.delete"),
  "data-testid": `button-avail-delete-archived-${id}`,
});

const DATE_TO_ARCHIVED_COLUMNS: DataTableColumn<AvailRow>[] = [
  {
    id: "date",
    header: <FactoryLoadingMessage k="factory-loading.date" />,
    headerClassName: "w-36",
    cell: (row) => row.date,
  },
  {
    id: "shippingCompany",
    header: <FactoryLoadingMessage k="factory-loading.shippingCompany" />,
    cell: (row) => row.shippingCompany,
  },
  {
    id: "availableContainers",
    header: <FactoryLoadingMessage k="factory-loading.availableContainers" />,
    headerClassName: "w-40",
    cell: (row) => row.availableContainers,
  },
  {
    id: "note",
    header: <FactoryLoadingMessage k="factory-loading.note" />,
    className: "text-muted-foreground",
    cell: (row) => row.note || "—",
  },
  {
    id: "details",
    header: <FactoryLoadingMessage k="factory-loading.details" />,
    className: "text-muted-foreground",
    cell: (row) => row.details || "—",
  },
  {
    id: "archived",
    header: <FactoryLoadingMessage k="factory-loading.archived" />,
    headerClassName: "w-44",
    className: "whitespace-nowrap text-muted-foreground",
    cell: (row) => (row.archivedAt ? new Date(row.archivedAt).toLocaleString() : "—"),
  },
];

function shippingAvailabilityTableColumns({
  recordChanges,
  archiveMutation,
  deleteMutation,
}: {
  recordChanges: ExistingRecordChangeAccess;
  archiveMutation: UseMutationResult<Response, ClientErrorLike, { id: number; archived: boolean }, unknown>;
  deleteMutation: UseMutationResult<Response, ClientErrorLike, number, unknown>;
}): DataTableColumn<AvailRow>[] {
  return [
    ...DATE_TO_ARCHIVED_COLUMNS,
    {
      id: "actions",
      header: "",
      label: factoryLoadingText("factory-loading.actions"),
      headerClassName: "w-40",
      phone: "actions",
      cell: (row) => {
        return (
          recordChanges.allowed && (
            <div className="flex items-center justify-end gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => archiveMutation.mutate({ id: row.id, archived: false })}
                disabled={archiveMutation.isPending}
                data-testid={`button-avail-restore-${row.id}`}
              >
                <RotateCcw className="h-3.5 w-3.5 me-1" /> <FactoryLoadingMessage k="factory-loading.restore" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={voidAsync(async () => {
                  if (await confirmDestructive(factoryLoadingText("factory-loading.delete")))
                    deleteMutation.mutate(row.id);
                })}
                disabled={deleteMutation.isPending}
                {...deleteArchivedButton(row.id)}
              >
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </div>
          )
        );
      },
    },
  ];
}

export function ShippingAvailabilityTable() {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const {
    recordChanges,
    canAddRow,
    editing,
    setEditing,
    setAdding,
    adding,
    expanded,
    setExpanded,
    setArchivedExpanded,
    archivedExpanded,
    newRow,
    setNewRow,
    isLoading,
    isError,
    refetch,
    activeRows,
    archivedRows,
    addMutation,
    saveMutation,
    archiveMutation,
    deleteMutation,
    startEdit,
    handleAddKey,
    handleEditKey,
  } = useShippingAvailabilityTableState();
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const canFilter = !isLoading && !isError && !adding && !editing;
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, canFilter]);
  const rules = useToolbarColumnRules(
    canFilter ? activeRows : [],
    availabilityColumns,
    scope,
    "shipping-availability",
    t("factory-loading.availabilityFilters")
  );
  const archiveRules = useArchiveRules(isLoading, isError, archivedRows, selectedCompany);

  const renderShippingAvailabilityTableContent = () => (
    <div className="overflow-x-auto">
      <div className="px-3 pt-2">{rules.controls}</div>
      {rules.noMatches && (
        <p className="px-3 py-2 text-sm text-muted-foreground">{t("factory-loading.noAvailabilityRowsMatch")}</p>
      )}
      <Table mobileLayout="cards" data-mobile-card-density="compact" className="text-xs">
        <TableHeader>
          <TableRow>
            <TableHead className="text-xs w-36">{t("factory-loading.date")}</TableHead>
            <TableHead className="text-xs">{t("factory-loading.shippingCompany")}</TableHead>
            <TableHead className="text-xs w-40">{t("factory-loading.availableContainers")}</TableHead>
            <TableHead className="text-xs">{t("factory-loading.note")}</TableHead>
            <TableHead className="text-xs">{t("factory-loading.details")}</TableHead>
            <ActionsHead className="text-xs w-40" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin inline me-2" />
                {t("factory-loading.loading3")}
              </TableCell>
            </TableRow>
          ) : isError ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-6 text-destructive">
                {t("factory-loading.couldNotLoadAvailability")}{" "}
                <Button size="sm" variant="outline" onClick={() => void refetch()}>
                  {t("factory-loading.retry")}
                </Button>
              </TableCell>
            </TableRow>
          ) : activeRows.length === 0 && !adding ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                {t("factory-loading.noActiveRowsClick")}
              </TableCell>
            </TableRow>
          ) : (
            <ShippingAvailabilityTableContent
              activeRows={canFilter ? rules.filteredRows : activeRows}
              adding={adding}
              addMutation={addMutation}
              archiveMutation={archiveMutation}
              canAddRow={canAddRow}
              deleteMutation={deleteMutation}
              editing={editing}
              handleAddKey={handleAddKey}
              handleEditKey={handleEditKey}
              newRow={newRow}
              recordChanges={recordChanges}
              saveMutation={saveMutation}
              setAdding={setAdding}
              setEditing={setEditing}
              setNewRow={setNewRow}
              startEdit={startEdit}
            />
          )}
        </TableBody>
      </Table>
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="rounded-md border overflow-hidden">
        <div className={`flex items-center justify-between px-4 py-3 bg-muted/20 ${expanded ? "border-b" : ""}`}>
          <button
            type="button"
            className="flex flex-1 items-center gap-2 text-start text-sm font-medium text-muted-foreground hover:text-foreground"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            data-testid="button-toggle-availability"
          >
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
            <span>{t("factory-loading.containerAvailability")}</span>
            <span className="text-xs text-muted-foreground">({activeRows.length})</span>
          </button>
          {canAddRow && (
            <Button
              size="sm"
              onClick={() => {
                setExpanded(true);
                setAdding(true);
              }}
              disabled={adding}
              data-testid="button-add-availability"
            >
              <Plus className="h-3.5 w-3.5 me-1" /> {t("factory-loading.addRow")}
            </Button>
          )}
        </div>
        {expanded && renderShippingAvailabilityTableContent()}
      </div>

      <div className="rounded-md border overflow-hidden">
        <button
          type="button"
          className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-muted-foreground hover-elevate bg-muted/20"
          onClick={() => setArchivedExpanded((value) => !value)}
          aria-expanded={archivedExpanded}
          data-testid="button-toggle-archived-availability"
        >
          <span className="flex items-center gap-2">
            {archivedExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
            )}
            {tNode("factory-loading.archivedContainerAvailability", {
              count: <span className="text-xs">({archivedRows.length})</span>,
            })}
          </span>
          <span className="text-xs">{t("factory-loading.archivedRowsStayHere")}</span>
        </button>

        {archivedExpanded &&
          (archivedRows.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-muted-foreground">
              {t("factory-loading.noArchivedAvailabilityRows")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="px-3 pt-2">{archiveRules.controls}</div>
              {archiveRules.noMatches && (
                <p className="px-3 py-2 text-sm text-muted-foreground">{t("factory-loading.noArchivedRowsMatch")}</p>
              )}
              <DataTable
                columns={shippingAvailabilityTableColumns({ recordChanges, archiveMutation, deleteMutation })}
                rows={isError ? archivedRows : archiveRules.filteredRows}
                rowKey={(row) => row.id}
                rowProps={(row) => ({ className: "opacity-70", "data-testid": `row-archived-avail-${row.id}` })}
              />
            </div>
          ))}
      </div>
    </div>
  );
}

function useArchiveRules(
  isLoading: boolean,
  isError: boolean,
  archivedRows: ReturnType<typeof useShippingAvailabilityTableState>["archivedRows"],
  selectedCompany: import("@/contexts/CompanyContext").Company | null | undefined
) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return useToolbarColumnRules(
    !isLoading && !isError ? archivedRows : [],
    archivedAvailabilityColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, isError]),
    "shipping-availability-archive",
    t("factory-loading.archivedAvailabilityFilters")
  );
}
