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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronDown, ChevronRight, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useShippingAvailabilityTableState } from "./useShippingAvailabilityTableState";
import { ShippingAvailabilityTableContent } from "./ShippingAvailabilityTableContent";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";

const deleteArchivedButton = (id: number) => ({
  "aria-label": "Delete",
  "data-testid": `button-avail-delete-archived-${id}`,
});

type AvailabilityState = ReturnType<typeof useShippingAvailabilityTableState>;
type ArchivedAvailabilityRowProps = Pick<AvailabilityState, "recordChanges" | "archiveMutation" | "deleteMutation"> & {
  row: AvailabilityState["archivedRows"][number];
};

export function ShippingAvailabilityTable() {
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
    "Availability filters"
  );
  const archiveRules = useArchiveRules(isLoading, isError, archivedRows, selectedCompany);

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
            <span>Container Availability</span>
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
              <Plus className="h-3.5 w-3.5 me-1" /> Add Row
            </Button>
          )}
        </div>

        {expanded && (
          <div className="overflow-x-auto">
            <div className="px-3 pt-2">{rules.controls}</div>
            {rules.noMatches && (
              <p className="px-3 py-2 text-sm text-muted-foreground">No availability rows match the column filters.</p>
            )}
            <Table mobileLayout="cards" data-mobile-card-density="compact" className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs w-36">Date</TableHead>
                  <TableHead className="text-xs">Shipping Company</TableHead>
                  <TableHead className="text-xs w-40">Available Containers</TableHead>
                  <TableHead className="text-xs">Note</TableHead>
                  <TableHead className="text-xs">Details</TableHead>
                  <ActionsHead className="text-xs w-40" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin inline me-2" />
                      Loading…
                    </TableCell>
                  </TableRow>
                ) : isError ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-destructive">
                      Could not load availability.{" "}
                      <Button size="sm" variant="outline" onClick={() => void refetch()}>
                        Retry
                      </Button>
                    </TableCell>
                  </TableRow>
                ) : activeRows.length === 0 && !adding ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                      No active rows. Click "Add Row" to start.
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
        )}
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
            Archived Container Availability
            <span className="text-xs">({archivedRows.length})</span>
          </span>
          <span className="text-xs">Archived rows stay here until restored or deleted</span>
        </button>

        {archivedExpanded &&
          (archivedRows.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-muted-foreground">
              No archived availability rows yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="px-3 pt-2">{archiveRules.controls}</div>
              {archiveRules.noMatches && (
                <p className="px-3 py-2 text-sm text-muted-foreground">No archived rows match the column filters.</p>
              )}
              <Table mobileLayout="cards" data-mobile-card-density="compact" className="text-xs">
                {renderTableHeader()}
                <TableBody>
                  {(isError ? archivedRows : archiveRules.filteredRows).map((row) => (
                    <ArchivedAvailabilityRow
                      key={row.id}
                      row={row}
                      recordChanges={recordChanges}
                      archiveMutation={archiveMutation}
                      deleteMutation={deleteMutation}
                    />
                  ))}
                </TableBody>
              </Table>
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
  return useToolbarColumnRules(
    !isLoading && !isError ? archivedRows : [],
    archivedAvailabilityColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, isError]),
    "shipping-availability-archive",
    "Archived availability filters"
  );
}

function renderTableHeader() {
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="text-xs w-36">Date</TableHead>
        <TableHead className="text-xs">Shipping Company</TableHead>
        <TableHead className="text-xs w-40">Available Containers</TableHead>
        <TableHead className="text-xs">Note</TableHead>
        <TableHead className="text-xs">Details</TableHead>
        <TableHead className="text-xs w-44">Archived</TableHead>
        <ActionsHead className="text-xs w-40" />
      </TableRow>
    </TableHeader>
  );
}

function ArchivedAvailabilityRow({
  row,
  recordChanges,
  archiveMutation,
  deleteMutation,
}: ArchivedAvailabilityRowProps) {
  return (
    <TableRow className="opacity-70" data-testid={`row-archived-avail-${row.id}`}>
      <TableCell>{row.date}</TableCell>
      <TableCell>{row.shippingCompany}</TableCell>
      <TableCell>{row.availableContainers}</TableCell>
      <TableCell className="text-muted-foreground">{row.note || "—"}</TableCell>
      <TableCell className="text-muted-foreground">{row.details || "—"}</TableCell>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        {row.archivedAt ? new Date(row.archivedAt).toLocaleString() : "—"}
      </TableCell>
      <TableCell>
        {recordChanges.allowed && (
          <div className="flex items-center justify-end gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => archiveMutation.mutate({ id: row.id, archived: false })}
              disabled={archiveMutation.isPending}
              data-testid={`button-avail-restore-${row.id}`}
            >
              <RotateCcw className="h-3.5 w-3.5 me-1" /> Restore
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={voidAsync(async () => {
                if (await confirmDestructive("Delete")) deleteMutation.mutate(row.id);
              })}
              disabled={deleteMutation.isPending}
              {...deleteArchivedButton(row.id)}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}
