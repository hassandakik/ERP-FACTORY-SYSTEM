import { useState } from "react";
import type { ReportTable } from "@shared/factoryIntelligence/report";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import type { Drill } from "./DrillSheet";
import { drillFrom } from "./DrillSheet";
import { type ColumnChoice, ReportTableView, type RowAction } from "./ReportTableView";

type Props = {
  tables: readonly ReportTable[];
  scope: string;
  choice: ColumnChoice;
  rowActions: Partial<Record<string, RowAction>>;
  onDrill: (drill: Drill) => void;
};

/** One card with a tab for each table, so the page ends where the reader looks and not ten tables later. */
export function ReportTables({ tables, scope, choice, rowActions, onDrill }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [chosen, setChosen] = useState<string | null>(null);
  // A table can leave the report with a new period; the first one takes its place.
  const active = tables.find((table) => table.id === chosen)?.id ?? tables[0].id;
  return (
    <Card className="min-w-0 p-3 sm:p-4" data-testid="report-tables">
      <Tabs value={active} onValueChange={setChosen}>
        <TabsList sticky={false} aria-label={t("factory.ownerIntelligence.detailTables")}>
          {tables.map((table) => (
            <TabsTrigger key={table.id} value={table.id} data-testid={`tab-${table.id}`}>
              {table.title}
            </TabsTrigger>
          ))}
        </TabsList>
        {tables.map((table) => (
          <TabsContent key={table.id} value={table.id} className="mt-3 min-w-0 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm text-muted-foreground">
                <bdi>{table.note}</bdi>
              </p>
              <span className="shrink-0 print:hidden">{choice.options(table.id, table.columns)}</span>
            </div>
            <ReportTableView
              table={table}
              scope={scope}
              visible={choice.visible(table.id, table.columns)}
              onRow={(row, target) => onDrill(drillFrom(table, row, target))}
              action={rowActions[table.id]}
            />
          </TabsContent>
        ))}
      </Tabs>
    </Card>
  );
}
