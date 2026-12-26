import { useState } from "react";
import { DaybookHeader, DaybookPage } from "@/components/daybook/DaybookFrame";
import { Badge } from "@/components/ui/badge";
import { OfflineSavedPagePicker } from "@/components/OfflineSavedPagePicker";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseSavedDaybook } from "./savedDaybook";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog, daybookText } from "@/i18n/catalog/daybook";

export function OfflineDaybook({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const available = reads
    .map((row) => parseSavedDaybook(row, now))
    .filter((row) => row !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  const options = new Map<string, (typeof available)[number]>();
  for (const row of available) if (!options.has(row.key)) options.set(row.key, row);
  // Only the first render may pick the newest saved range. A selected range
  // that expires must not be replaced with a different period.
  const [view, setView] = useState(() => ({ key: available[0]?.key ?? "", page: 1 }));
  const key = view.key;
  const metadata = key ? options.get(key) : undefined;
  const current = available.find((item) => item.key === key && item.page === view.page);
  const savedPages = available.filter((item) => item.key === key);
  const coherentRevision =
    current?.revision &&
    savedPages.length === Math.max(1, current.totalPages) &&
    savedPages.every(
      (item) =>
        item.revision === current.revision && item.total === current.total && item.totalPages === current.totalPages
    )
      ? current.revision
      : null;

  return (
    <DaybookPage className="sm:p-4 md:p-6" data-testid="offline-daybook">
      <DaybookHeader title={t("daybook.daybook")} showBackButton={false} meta={t("daybook.savedRecordsReadOnly")} />
      <p className="text-sm text-muted-foreground">{t("daybook.amountsBalancesAndVoucher")}</p>
      {options.size > 0 && (
        <label>
          <span className="me-2">{t("daybook.savedDateRange")}</span>
          <select
            className="rounded border bg-background p-2"
            value={key ?? ""}
            onChange={(e) => setView({ key: e.target.value, page: 1 })}
          >
            {key && !metadata && <option value={key}>{t("daybook.selectedRangeUnavailable")}</option>}
            {Array.from(options.values()).map((item) => (
              <option key={item.key} value={item.key}>
                {savedRangeLabel(item)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!current ? (
        <p role="status">{tNode("daybook.daybookPageWasnT", { page: view.page })}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("daybook.savedAt", { cachedAt: formatDateTime(current.cachedAt) })}
          </p>
          {current.rows.length === 0 ? (
            <p>{t("daybook.noRecordsInThis")}</p>
          ) : (
            <ErpListTable
              companyId={companyId}
              pageKey="daybook"
              showDensityControl={false}
              scrollLabel={t("daybook.savedDaybookEntries")}
            >
              <SavedDaybookHead />
              <TableBody>
                {current.rows.map((row, index) => (
                  <TableRow key={index}>
                    <TableCell>{row.date}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{row.type}</Badge>
                    </TableCell>
                    <TableCell>{row.reference}</TableCell>
                    <TableCell>{row.description}</TableCell>
                    <TableCell>{row.status}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          )}
        </>
      )}
      <OfflineSavedPagePicker
        page={view.page}
        pages={savedPages}
        coherentRevision={coherentRevision}
        onPageChange={(page) => setView({ key, page })}
      />
    </DaybookPage>
  );
}

function savedRangeLabel(item: NonNullable<ReturnType<typeof parseSavedDaybook>>) {
  return daybookText("daybook.toFirstPerPage", {
    startDate: item.startDate,
    endDate: item.endDate,
    value: item.sort === "asc" ? daybookText("daybook.oldest") : daybookText("daybook.newest"),
    pageSize: item.pageSize,
    value2: item.hidden ? ` ${daybookText("daybook.historicalTransfersHidden")}` : "",
  });
}

function SavedDaybookHead() {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <TableHeader>
      <TableRow>
        {[
          t("daybook.date"),
          t("daybook.type"),
          t("daybook.reference"),
          t("daybook.description"),
          t("daybook.status"),
        ].map((column) => (
          <TableHead key={column}>{column}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}
