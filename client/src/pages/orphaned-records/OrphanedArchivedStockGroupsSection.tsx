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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { orphanedRecordsCatalog, orphanedRecordsText, OrphanedRecordsMessage } from "@/i18n/catalog/orphaned-records";

/** Restore or permanently delete one archived stock group. */
function ArchivedStockGroupActionsCell({
  orp,
  archive,
}: {
  orp: Parameters<typeof OrphanedArchivedStockGroupsSection>[0]["orp"];
  archive: StockGroupArchive;
}) {
  const { t } = useModuleTranslation(orphanedRecordsCatalog);
  return (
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
          {t("orphaned-records.restore")}
        </Button>
        <Button
          size="sm"
          variant="destructive"
          onClick={() => orp.deleteArchiveMutation.mutate({ archiveId: archive.id, permanent: true })}
          disabled={orp.deleteArchiveMutation.isPending}
          data-testid={`button-delete-archive-${archive.id}`}
        >
          <Trash2 className="h-4 w-4 me-1" />
          {t("orphaned-records.delete")}
        </Button>
      </div>
    </TableCell>
  );
}

export function OrphanedArchivedStockGroupsSection({ orp }: { orp: ReturnType<typeof useOrphanedRecordsPageModel> }) {
  const { t } = useModuleTranslation(orphanedRecordsCatalog);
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
        <ErrorState
          onAction={() => void orp.refetchArchives()}
          actionLabel={t("orphaned-records.tryAgain")}
          className="py-8"
        />
      ) : orp.stockGroupArchives.length === 0 ? (
        renderNoArchivedStockGroups()
      ) : (
        <>
          {!orp.archivesError && (
            <StockReportColumnControls menus={menus} note={t("orphaned-records.filtersAffectOnlyDisplayed")} />
          )}
          {visible.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t("orphaned-records.noArchivesMatchThese")}
            </p>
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
                    <ArchivedStockGroupActionsCell orp={orp} archive={archive} />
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
                    <p className="text-xs text-muted-foreground">{t("orphaned-records.items")}</p>
                    <p>{archive.itemCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">{t("orphaned-records.qty")}</p>
                    <p className="font-mono">{parseFloat(archive.totalQuantity).toFixed(3)}</p>
                  </div>
                  {costsAllowed && (
                    <div>
                      <p className="text-xs text-muted-foreground">{t("orphaned-records.value")}</p>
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
                    {t("orphaned-records.restore")}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => orp.deleteArchiveMutation.mutate({ archiveId: archive.id, permanent: true })}
                    disabled={orp.deleteArchiveMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4 me-1" />
                    {t("orphaned-records.delete")}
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
      title={orphanedRecordsText("orphaned-records.noArchivedStockGroups")}
      description={orphanedRecordsText("orphaned-records.archiveStockGroupsFrom")}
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
        <TableHead>{header("group", orphanedRecordsText("orphaned-records.stockGroup"))}</TableHead>
        <TableHead>{header("location", orphanedRecordsText("orphaned-records.location"))}</TableHead>
        <TableHead className="text-end">{header("items", orphanedRecordsText("orphaned-records.items"))}</TableHead>
        <TableHead className="text-end">{header("qty", orphanedRecordsText("orphaned-records.totalQty"))}</TableHead>
        {costsAllowed && (
          <TableHead className="text-end">
            {header("value", orphanedRecordsText("orphaned-records.totalValue"))}
          </TableHead>
        )}
        <TableHead>{header("date", orphanedRecordsText("orphaned-records.archivedDate"))}</TableHead>
        <TableHead>
          <OrphanedRecordsMessage k="orphaned-records.actions" />
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function buildDefinitions(costsAllowed: boolean): StockReportColumn<StockGroupArchive>[] {
  return [
    {
      id: "group",
      label: orphanedRecordsText("orphaned-records.stockGroup"),
      kind: "text",
      value: (r) => r.stockGroupName,
    },
    {
      id: "location",
      label: orphanedRecordsText("orphaned-records.location"),
      kind: "text",
      value: (r) => r.locationName,
    },
    { id: "items", label: orphanedRecordsText("orphaned-records.items"), kind: "number", value: (r) => r.itemCount },
    {
      id: "qty",
      label: orphanedRecordsText("orphaned-records.totalQty"),
      kind: "number",
      value: (r) => r.totalQuantity,
    },
    ...(costsAllowed
      ? [
          {
            id: "value",
            label: orphanedRecordsText("orphaned-records.totalValue"),
            kind: "number" as const,
            value: (r: StockGroupArchive) => r.totalValue,
          },
        ]
      : []),
    {
      id: "date",
      label: orphanedRecordsText("orphaned-records.archivedDate"),
      kind: "date",
      value: (r) => String(r.archivedAt ?? "").slice(0, 10) || null,
    },
  ];
}

function renderArchiveHeading() {
  return (
    <div className="flex items-center gap-3 mb-4">
      <Archive className="h-6 w-6 text-blue-500" />
      <div>
        <h2 className="text-xl font-semibold" data-testid="heading-archived-stock-groups">
          <OrphanedRecordsMessage k="orphaned-records.archivedStockGroups" />
        </h2>
        <p className="text-sm text-muted-foreground">
          <OrphanedRecordsMessage k="orphaned-records.stockGroupsThatHave" />
        </p>
      </div>
    </div>
  );
}
