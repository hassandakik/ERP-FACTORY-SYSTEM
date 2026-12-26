import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./ProfessionalFinancialStatements.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErpReportExportMenu } from "@/erp-core";
import { exportedCsv, type Package } from "./ProfessionalFinancialStatementsExportedCsv";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { professionalFinancialStatementsCatalog } from "@/i18n/catalog/professional-financial-statements";

export function FinancialStatementsPeriodCard({
  start,
  setStart,
  end,
  setEnd,
  data,
  pkg,
  compare,
  setCompare,
}: {
  start: string;
  setStart: Dispatch<SetStateAction<string>>;
  end: string;
  setEnd: Dispatch<SetStateAction<string>>;
  data: UseQueryResult<Package, Error>;
  pkg: Package | undefined;
  compare: boolean;
  setCompare: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(professionalFinancialStatementsCatalog);
  return (
    <Card className="print:hidden">
      <CardHeader>
        <CardTitle>{t("professional-financial-statements.statementPeriod")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <BrowseRangeNavigation
            from={start}
            to={end}
            onChange={(from, to) => {
              setStart(from);
              setEnd(to);
            }}
            scopeKey="financial-statements"
            className="sm:col-span-2"
          >
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <Label htmlFor="statement-from">{t("professional-financial-statements.periodStart")}</Label>
                <Input id="statement-from" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="statement-end">{t("professional-financial-statements.asOfDate")}</Label>
                <Input id="statement-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </div>
          </BrowseRangeNavigation>
          <div className="flex items-end gap-2">
            <Button variant="outline" disabled={data.isFetching} onClick={voidAsync(() => data.refetch())}>
              {t("professional-financial-statements.refresh")}
            </Button>
            <ExportCsvSection pkg={pkg} />
          </div>
        </div>
        <label className="flex gap-2 items-center text-sm">
          <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
          {t("professional-financial-statements.compareWithTheImmediately")}
        </label>
        <p className="text-xs text-muted-foreground">{t("professional-financial-statements.defaultJanuary1To")}</p>
      </CardContent>
    </Card>
  );
}

function ExportCsvSection({ pkg }: { pkg: Package | undefined }) {
  const { t } = useModuleTranslation(professionalFinancialStatementsCatalog);
  return (
    <ErpReportExportMenu
      options={[
        {
          id: "statements-csv",
          label: t("professional-financial-statements.exportCsv"),
          kind: "csv",
          disabled: !pkg,
          onSelect: () => {
            if (pkg) exportedCsv(pkg);
          },
        },
        {
          id: "statements-print",
          label: t("professional-financial-statements.print"),
          kind: "print",
          onSelect: () => window.print(),
        },
      ]}
    />
  );
}
