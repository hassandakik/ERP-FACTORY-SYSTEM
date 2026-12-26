// Extracted from ./FactoryWaste.tsx
import type { WasteEntry } from "@/pages/factory/waste/FactoryWasteHelpers";
import type { DataTableColumn } from "@/components/ui/data-table";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { useFactoryWasteState } from "./useFactoryWasteState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, FactoryRawMessage } from "@/i18n/catalog/factory-raw";

const TYPE_TO_CONTAINER_COLUMNS: DataTableColumn<WasteEntry>[] = [
  {
    id: "type",
    header: <FactoryRawMessage k="factory-raw.type" />,
    className: "text-sm",
    cell: (entry) => entry.wasteType || "—",
  },
  { id: "kg", header: "KG", className: "font-mono", cell: (entry) => entry.kgWaste },
  { id: "reason", header: <FactoryRawMessage k="factory-raw.reason" />, cell: (entry) => entry.reason || "—" },
  {
    id: "mixBatch",
    header: <FactoryRawMessage k="factory-raw.mixBatch" />,
    className: "font-mono",
    cell: (entry) => entry.mixBatchId ?? "—",
  },
  {
    id: "supplier",
    header: <FactoryRawMessage k="factory-raw.supplier" />,
    className: "font-mono",
    cell: (entry) => entry.supplierId ?? "—",
  },
  {
    id: "container",
    header: <FactoryRawMessage k="factory-raw.container" />,
    className: "font-mono",
    cell: (entry) => entry.containerId ?? "—",
  },
];

export function FactoryWasteCard({
  deleteMutation,
  formatDisplayDate,
  recordChanges,
  setPendingDeleteId,
  wasteQuery,
}: Pick<
  ReturnType<typeof useFactoryWasteState>,
  "deleteMutation" | "formatDisplayDate" | "recordChanges" | "setPendingDeleteId" | "wasteQuery"
>) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("factory-raw.wasteEntries")}</CardTitle>
      </CardHeader>
      <CardContent>
        {wasteQuery.isLoading ? (
          <LoadingState title={t("factory-raw.loadingWasteEntries")} data-testid="loading-spinner" />
        ) : wasteQuery.isError && !wasteQuery.data ? (
          <ErrorState onAction={() => void wasteQuery.refetch()} actionLabel={t("factory-raw.tryAgain")} />
        ) : !Array.isArray(wasteQuery.data) || wasteQuery.data.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-muted-foreground" data-testid="text-no-data">
              {t("factory-raw.noWasteEntriesFor")}
            </p>
          </div>
        ) : (
          <div className="table-responsive">
            <DataTable
              columns={[
                {
                  id: "date",
                  header: t("factory-raw.date"),
                  className: "font-mono text-sm",
                  cell: (entry) => (entry.date ? formatDisplayDate(entry.date) : "—"),
                },
                ...TYPE_TO_CONTAINER_COLUMNS,
                {
                  id: "actions",
                  header: t("factory-raw.actions"),
                  phone: "actions",
                  cell: (entry) => {
                    return (
                      recordChanges.allowed && (
                        <Button
                          aria-label={t("factory-raw.delete2")}
                          size="icon"
                          variant="ghost"
                          onClick={() => setPendingDeleteId(entry.id)}
                          disabled={deleteMutation.isPending}
                          data-testid={`button-delete-waste-${entry.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )
                    );
                  },
                },
              ]}
              rows={wasteQuery.data}
              rowKey={(entry, idx) => entry.id ?? idx}
              rowProps={(entry) => ({ "data-testid": `row-waste-${entry.id}` })}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
