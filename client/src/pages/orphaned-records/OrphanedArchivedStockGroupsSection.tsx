// Extracted from ./OrphanedRecords.tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Archive, RotateCcw, Trash2 } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { useOrphanedRecordsPageModel } from "./OrphanedRecordsPageModel";
import type { StockGroupArchive } from "./orphanedRecordsTypes";
import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";

export function OrphanedArchivedStockGroupsSection({ orp }: { orp: ReturnType<typeof useOrphanedRecordsPageModel> }) {
  const costFields = useErpCostFields();
  const costsAllowed = costFields !== undefined && !areErpExportCostsHidden(costFields, "stock_rates");
  const definitions: StockReportColumn<StockGroupArchive>[] = buildDefinitions(costsAllowed);
  const menus = useStockReportColumnMenus(
    orp.archivesLoading || orp.archivesError ? [] : orp.stockGroupArchives,
    definitions,
    JSON.stringify(["stock-group-archives", orp.archivesLoading, orp.archivesError]),
    "archived-stock-group"
  );
  const visible = orp.archivesError ? orp.stockGroupArchives : menus.filteredRows;
  const header = (field: string, label: string) =>
    !orp.archivesError && menus.fields.includes(field) ? menus.render(field, "desktop") : label;
  return (
    <Card className="p-4 md:p-6">
      {renderArchiveHeading()}

      {orp.archivesLoading ? (
        <LoadingState className="py-8" />
      ) : orp.archivesError && orp.stockGroupArchives.length === 0 ? (
        <ErrorState onAction={() => void orp.refetchArchives()} actionLabel="Try again" className="py-8" />
      ) : orp.stockGroupArchives.length === 0 ? (
        renderNoArchivedStockGroups()
      ) : (
        <>
          {!orp.archivesError && (
            <StockReportColumnControls
              menus={menus}
              note="Filters affect only displayed archives; restore and delete remain individual-record actions."
            />
          )}
          {visible.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No archives match these filters.</p>
          )}
          <div className="hidden md:block phone-land:hidden">
            <Table mobileLayout="cards">
              {renderTableHeader(header, costsAllowed)}
              <TableBody>
                {visible.map((archive) => (
                  <TableRow key={archive.id} data-testid={`row-archive-${archive.id}`}>
                    <TableCell className="font-medium" data-testid={`text-archive-group-${archive.id}`}>
                      {archive.stockGroupName}
                    </TableCell>
                    <TableCell data-testid={`text-archive-location-${archive.id}`}>{archive.locationName}</TableCell>
                    <TableCell className="text-end" data-testid={`text-archive-items-${archive.id}`}>
                      {archive.itemCount}
                    </TableCell>
                    <TableCell className="text-end font-mono" data-testid={`text-archive-qty-${archive.id}`}>
                      {parseFloat(archive.totalQuantity).toFixed(3)}
                    </TableCell>
                    {costsAllowed && (
                      <TableCell className="text-end font-mono" data-testid={`text-archive-value-${archive.id}`}>
                        {orp.formatAmount(archive.totalValue)}
                      </TableCell>
                    )}
                    <TableCell data-testid={`text-archive-date-${archive.id}`}>
                      {orp.formatDisplayDate(archive.archivedAt)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => orp.restoreArchiveMutation.mutate(archive.id)}
                          disabled={orp.restoreArchiveMutation.isPending}
                          data-testid={`button-restore-archive-${archive.id}`}
                        >
                          <RotateCcw className="h-4 w-4 me-1" />
                          Restore
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => orp.deleteArchiveMutation.mutate({ archiveId: archive.id, permanent: true })}
                          disabled={orp.deleteArchiveMutation.isPending}
                          data-testid={`button-delete-archive-${archive.id}`}
                        >
                          <Trash2 className="h-4 w-4 me-1" />
                          Delete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="md:hidden phone-land:block space-y-3">
            {visible.map((archive) => (
              <Card key={archive.id} className="p-3" data-testid={`card-archive-${archive.id}`}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-medium text-sm">{archive.stockGroupName}</span>
                  <span className="text-sm text-muted-foreground">{archive.locationName}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm mb-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Items</p>
                    <p>{archive.itemCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Qty</p>
                    <p className="font-mono">{parseFloat(archive.totalQuantity).toFixed(3)}</p>
                  </div>
                  {costsAllowed && (
                    <div>
                      <p className="text-xs text-muted-foreground">Value</p>
                      <p className="font-mono">{orp.formatAmount(archive.totalValue)}</p>
                    </div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mb-2">{orp.formatDisplayDate(archive.archivedAt)}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => orp.restoreArchiveMutation.mutate(archive.id)}
                    disabled={orp.restoreArchiveMutation.isPending}
                  >
                    <RotateCcw className="h-4 w-4 me-1" />
                    Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => orp.deleteArchiveMutation.mutate({ archiveId: archive.id, permanent: true })}
                    disabled={orp.deleteArchiveMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4 me-1" />
                    Delete
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

function renderNoArchivedStockGroups() {
  return (
    <EmptyState
      icon={Archive}
      title="No archived stock groups"
      description="Archive stock groups from Location Inventory to clear and backup inventory data"
      className="py-8"
    />
  );
}

function renderTableHeader(
  header: (field: string, label: string) => string | React.JSX.Element,
  costsAllowed: boolean
) {
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>{header("group", "Stock Group")}</TableHead>
        <TableHead>{header("location", "Location")}</TableHead>
        <TableHead className="text-end">{header("items", "Items")}</TableHead>
        <TableHead className="text-end">{header("qty", "Total Qty")}</TableHead>
        {costsAllowed && <TableHead className="text-end">{header("value", "Total Value")}</TableHead>}
        <TableHead>{header("date", "Archived Date")}</TableHead>
        <TableHead>Actions</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function buildDefinitions(costsAllowed: boolean): StockReportColumn<StockGroupArchive>[] {
  return [
    { id: "group", label: "Stock Group", kind: "text", value: (r) => r.stockGroupName },
    { id: "location", label: "Location", kind: "text", value: (r) => r.locationName },
    { id: "items", label: "Items", kind: "number", value: (r) => r.itemCount },
    { id: "qty", label: "Total Qty", kind: "number", value: (r) => r.totalQuantity },
    ...(costsAllowed
      ? [{ id: "value", label: "Total Value", kind: "number" as const, value: (r: StockGroupArchive) => r.totalValue }]
      : []),
    { id: "date", label: "Archived Date", kind: "date", value: (r) => String(r.archivedAt ?? "").slice(0, 10) || null },
  ];
}

function renderArchiveHeading() {
  return (
    <div className="flex items-center gap-3 mb-4">
      <Archive className="h-6 w-6 text-blue-500" />
      <div>
        <h2 className="text-xl font-semibold" data-testid="heading-archived-stock-groups">
          Archived Stock Groups
        </h2>
        <p className="text-sm text-muted-foreground">
          Stock groups that have been cleared from locations (can be restored or permanently deleted)
        </p>
      </div>
    </div>
  );
}
