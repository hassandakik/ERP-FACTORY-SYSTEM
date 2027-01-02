import { useDateFormat } from "@/contexts/DateFormatContext";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { useMemo, useState } from "react";
import { searchAny } from "@shared/searchNormalization";
import { SURFACE_CLASS } from "@/components/pageLook";
import { SearchField } from "@/components/ui/search-field";
import { LedgerVoucherFigures } from "./LedgerVoucherFigures";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { prepareLedgerVoucherLines } from "./ledgerVoucherHeaders";
import { useLedgerVouchersState } from "./useLedgerVouchersState";
import { headerColumns } from "./headerColumns";
import { LedgerVouchersTable } from "./LedgerVouchersTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { voucherListsCatalog } from "@/i18n/catalog/voucher-lists";

type LedgerVouchersState = ReturnType<typeof useLedgerVouchersState>;
type LedgerRows = ReturnType<typeof prepareLedgerVoucherLines>;
type ExportLine = { date: string; type: string; particulars: string; debit: number; credit: number; balance: number };

export default function LedgerVouchers() {
  const { t } = useModuleTranslation(voucherListsCatalog);
  const {
    navigate,
    readScope,
    routePrefix,
    formatAmount,
    formatShortDate,
    accountId,
    year,
    month,
    periodFilter,
    setPeriodFilter,
    data,
    isLoading,
    isError,
    refetch,
    handleVoucherClick,
  } = useLedgerVouchersState();

  const isPhone = useErpPhoneLayout();
  const [search, setSearch] = useState("");
  const fullRows = useMemo(() => prepareLedgerVoucherLines(data), [data]);
  const menus = useLoadedTableColumnMenus(
    fullRows,
    headerColumns,
    JSON.stringify([readScope, routePrefix, accountId, year, month, periodFilter.fromDate, periodFilter.toDate]),
    "ledger-vouchers-column"
  );
  const visibleRows = searchLedgerRows(menus.filteredRows, search);
  const matchesAccountId = () => !accountId || !year || !month;
  if (matchesAccountId()) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">{t("voucher-lists.invalidParameters")}</p>
      </div>
    );
  }

  // The existing full-period export is intentionally independent of column filters.
  const exportLines: ExportLine[] = data
    ? [
        {
          date: "",
          type: "",
          particulars: t("voucher-lists.openingBalance"),
          debit: 0,
          credit: 0,
          balance: data.openingBalance,
        },
        ...fullRows.map((v) => ({
          date: formatShortDate(v.date),
          type: v.voucherType,
          particulars: v.particulars,
          debit: v.debit,
          credit: v.credit,
          balance: v.runningBalance,
        })),
      ]
    : [];
  return (
    <div className="min-h-dvh bg-background">
      {/* Header */}
      <div className="sm:px-4 sm:pt-4">
        <LedgerVouchersHeader
          accountId={accountId}
          data={data}
          exportLines={exportLines}
          navigate={navigate}
          periodFilter={periodFilter}
          routePrefix={routePrefix}
          setPeriodFilter={setPeriodFilter}
        />
      </div>

      <div className="space-y-4 sm:p-4">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-[400px] w-full" />
          </div>
        ) : isError && !data ? (
          <ErrorState onAction={() => void refetch()} actionLabel={t("voucher-lists.tryAgain")} />
        ) : data ? (
          <>
            {/* Vouchers Table */}
            <LedgerVoucherFigures data={data} formatAmount={formatAmount} />
            <section className={SURFACE_CLASS} aria-label={t("voucher-lists.accountStatement")}>
              <LedgerSearchRow
                search={search}
                setSearch={setSearch}
                visibleRows={visibleRows}
                columnsFiltered={menus.active}
                fullRows={fullRows}
              />
              <LedgerVouchersTable
                data={data}
                formatAmount={formatAmount}
                formatShortDate={formatShortDate}
                handleVoucherClick={handleVoucherClick}
                isPhone={isPhone}
                menus={menus}
                visibleRows={visibleRows}
              />
            </section>
          </>
        ) : (
          <Card>
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">{t("voucher-lists.noDataAvailable")}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function StatementPeriod({ data }: Pick<LedgerVouchersState, "data">) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  const { formatShortDate } = useDateFormat();
  return (
    <span>
      {t("voucher-lists.accountStatement")}
      {data && ` · ${formatShortDate(data.startDate)} – ${formatShortDate(data.endDate)}`}
    </span>
  );
}

function LedgerVouchersHeader({
  accountId,
  data,
  exportLines,
  navigate,
  periodFilter,
  routePrefix,
  setPeriodFilter,
}: Pick<LedgerVouchersState, "accountId" | "data" | "navigate" | "periodFilter" | "routePrefix" | "setPeriodFilter"> & {
  exportLines: ExportLine[];
}) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  return (
    <QuietPageHeader
      title={data?.account?.name || t("voucher-lists.loading")}
      onBack={() => navigate(`${routePrefix}/ledger-monthly/${accountId}`)}
      meta={<StatementPeriod data={data} />}
    >
      <ReportPeriodFilter
        jumpMode="day"
        initialUnit="month"
        value={periodFilter}
        onChange={setPeriodFilter}
        data-testid="ledger-vouchers-period-filter"
      />
      <RowsExportMenu
        title={t("voucher-lists.vouchers", { name: data?.account?.name ?? t("voucher-lists.ledger2") })}
        sheetName={t("voucher-lists.ledgerVouchers")}
        rows={exportLines}
        columns={[
          { header: t("voucher-lists.date"), value: (line) => line.date },
          { header: t("voucher-lists.type"), value: (line) => line.type },
          { header: t("voucher-lists.particulars"), value: (line) => line.particulars },
          { header: t("voucher-lists.debit"), value: (line) => (line.debit > 0 ? line.debit : null), type: "number" },
          {
            header: t("voucher-lists.credit"),
            value: (line) => (line.credit > 0 ? line.credit : null),
            type: "number",
          },
          {
            header: t("voucher-lists.balance"),
            value: (line) => (line.balance === 0 ? null : Math.abs(line.balance)),
            type: "number",
          },
          { header: "Dr/Cr", value: (line) => (line.balance === 0 ? "" : line.balance >= 0 ? "Cr" : "Dr") },
        ]}
        footer={
          data
            ? [
                "Current Balance",
                null,
                null,
                data.totals.debit > 0 ? data.totals.debit : null,
                data.totals.credit > 0 ? data.totals.credit : null,
                data.closingBalance === 0 ? null : Math.abs(data.closingBalance),
                data.closingBalance === 0 ? "" : data.closingBalance >= 0 ? "Cr" : "Dr",
              ]
            : undefined
        }
        period={data ? { from: data.startDate, to: data.endDate } : undefined}
        resource="erp.accounts"
      />
    </QuietPageHeader>
  );
}

function searchLedgerRows(rows: LedgerRows, search: string) {
  return rows.filter((row) => searchAny(search, row.particulars, row.voucherType));
}

/** Search inside the statement. Its totals and export keep covering the whole period. */
function LedgerSearchRow({
  search,
  setSearch,
  visibleRows,
  columnsFiltered,
  fullRows,
}: {
  search: string;
  setSearch: (value: string) => void;
  visibleRows: LedgerRows;
  columnsFiltered: boolean;
  fullRows: LedgerRows;
}) {
  const { t, tNode } = useModuleTranslation(voucherListsCatalog);
  const narrowed = columnsFiltered || search.trim() !== "";
  return (
    <div className="flex flex-wrap items-center gap-3 p-4">
      <SearchField
        value={search}
        onValueChange={setSearch}
        placeholder={t("voucher-lists.searchParticulars")}
        wrapperClassName="min-w-[12rem] flex-1"
        data-testid="input-ledger-search"
      />
      <p className="text-sm text-muted-foreground">
        {tNode("voucher-lists.voucherS", {
          count: visibleRows.length,
          value: narrowed ? ` ${t("voucher-lists.of", { count: String(fullRows.length) })}` : "",
        })}
        {narrowed && <span className="block">{t("voucher-lists.totalsAndExportStay")}</span>}
      </p>
    </div>
  );
}
