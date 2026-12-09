import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  readFinalizedVarianceRows,
  varianceFields,
  varianceKinds,
  varianceLabels,
  varianceNumericFields,
  varianceValues,
  type RetailVarianceDisplayRow,
} from "./retailVarianceColumnModel";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

const columns = defineLoadedTableColumns(varianceFields, varianceLabels, varianceKinds, varianceValues);
const noRows: RetailVarianceDisplayRow[] = [];

export function RetailStockCountVarianceTable({
  companyId,
  session,
  report,
}: {
  companyId: number;
  session: { id: number; locationId: number; code: string };
  report: unknown;
}) {
  const rows = useMemo(() => readFinalizedVarianceRows(report, session), [report, session]);
  const menus = useLoadedTableColumnMenus(
    rows ?? noRows,
    columns,
    `${companyId}:${session.id}:${session.locationId}`,
    "retail-variance-column"
  );
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Variance report — {session.code}</CardTitle>
        {rows && (
          <>
            <div className="flex flex-wrap gap-1 md:hidden phone-land:flex" aria-label="Variance column filters">
              {varianceFields.map((field) => (
                <span key={field}>{menus.render(field, "mobile")}</span>
              ))}
            </div>
            {menus.active && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  Showing {menus.filteredRows.length} of {rows.length} count lines
                </span>
                <Button type="button" size="sm" variant="outline" onClick={menus.clear}>
                  Clear column filters
                </Button>
              </div>
            )}
          </>
        )}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {!rows ? (
          <p role="alert" className="text-sm text-muted-foreground">
            Could not verify the complete variance report for this count.
          </p>
        ) : (
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                {varianceFields.map((field) => (
                  <th
                    key={field}
                    aria-label={varianceLabels[field]}
                    className={`p-2 ${field !== "product" ? "text-right" : ""}`}
                  >
                    <span className="md:hidden phone-land:inline">{varianceLabels[field]}</span>
                    <span className="hidden md:inline phone-land:hidden">{menus.render(field, "desktop")}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {menus.filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={varianceFields.length} className="p-3 text-center text-muted-foreground">
                    No count lines match these filters.
                  </td>
                </tr>
              ) : (
                menus.filteredRows.map((line) => (
                  <tr
                    key={line.id}
                    data-testid={`retail-variance-row-${line.id}`}
                    className="border-b last:border-0"
                    data-no-translate
                  >
                    <td className="p-2">
                      <div className="font-medium">{line.name || "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {line.color} · {line.size} · {line.barcode}
                      </div>
                    </td>
                    {varianceNumericFields.map((field) => (
                      <td key={field} className="p-2 text-right">
                        {line[field] ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </MobileCardsTable>
        )}
      </CardContent>
    </Card>
  );
}
