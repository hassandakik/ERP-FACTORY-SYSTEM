import type { ReactNode } from "react";
import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { ProductionTargetBonusReport, ProductionTargetBonusStatus } from "@shared/productionTargetBonusReporting";
import { labelled } from "../shared/factoryA11yProps";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factoryProductionCatalog,
  factoryProductionText,
  FactoryProductionMessage,
  type FactoryProductionMessageKey,
} from "@/i18n/catalog/factory-production";

type Report = ProductionTargetBonusReport;
const statuses: ProductionTargetBonusStatus[] = ["DRAFT", "PENDING", "APPROVED", "POSTED", "REJECTED", "VOIDED"];
const money = (value: string, currency: string) =>
  formatNumber(Number(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + currency;

const filterLabel = "space-y-1 text-xs text-muted-foreground";

type DateFilterProps = { label: string; value: string; onChange: (value: string) => void; testId: string };
function HistoryDateFilter({ label, value, onChange, testId }: DateFilterProps) {
  return (
    <label className={filterLabel}>
      {label}
      <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
    </label>
  );
}

type SelectFilterProps = {
  label: string;
  testId: string;
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: Array<[string, string]>;
};
function HistorySelectFilter({ label, testId, value, onChange, allLabel, options }: SelectFilterProps) {
  return (
    <div className={filterLabel}>
      <span>{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger {...labelled(label, testId)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{allLabel}</SelectItem>
          {options.map(([id, name]) => (
            <SelectItem key={id} value={id}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const workerOptions = (rows: Report["rows"]): Array<[string, string]> =>
  [...new Map(rows.map((row) => [row.workerId, row.workerNameSnapshot])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([id, name]) => [String(id), name]);

type FiltersProps = {
  start: string;
  end: string;
  worker: string;
  status: string;
  rows: Report["rows"];
  setStart: (value: string) => void;
  setEnd: (value: string) => void;
  setWorker: (value: string) => void;
  setStatus: (value: string) => void;
};
export function ProductionBonusHistoryFilters(props: FiltersProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <BrowseRangeNavigation
        from={props.start}
        to={props.end}
        onChange={(from, to) => {
          props.setStart(from);
          props.setEnd(to);
        }}
        scopeKey="production-bonus-history"
        className="sm:col-span-2"
      >
        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
          <HistoryDateFilter
            label={t("factory-production.productionFrom")}
            value={props.start}
            onChange={props.setStart}
            testId="bonus-report-from"
          />
          <HistoryDateFilter
            label={t("factory-production.productionThrough")}
            value={props.end}
            onChange={props.setEnd}
            testId="bonus-report-to"
          />
        </div>
      </BrowseRangeNavigation>
      <HistorySelectFilter
        label={t("factory-production.workerStatement")}
        testId="bonus-report-worker"
        value={props.worker}
        onChange={props.setWorker}
        allLabel={t("factory-production.allWorkers")}
        options={workerOptions(props.rows)}
      />
      <HistorySelectFilter
        label={t("factory-production.reviewPaymentStatus")}
        testId="bonus-report-status"
        value={props.status}
        onChange={props.setStatus}
        allLabel={t("factory-production.allStatuses")}
        options={statuses.map((item) => [item, item])}
      />
    </div>
  );
}

const summaryCards = (summary: Report["currencies"][number]) => [
  {
    key: "accepted",
    title: factoryProductionText("factory-production.accepted"),
    value: summary.accepted,
    currency: summary.currency,
  },
  {
    key: "unpaid",
    title: factoryProductionText("factory-production.approvedUnpaid"),
    value: summary.approvedUnpaid,
    currency: summary.currency,
  },
  {
    key: "paid",
    title: factoryProductionText("factory-production.postedPaid"),
    value: summary.paid,
    currency: summary.currency,
  },
  {
    key: "pending",
    title: factoryProductionText("factory-production.pendingProposal"),
    value: summary.pendingProposed,
    currency: summary.currency,
  },
];

export function ProductionBonusHistorySummary({ currencies }: { currencies: Report["currencies"] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {currencies.flatMap(summaryCards).map((summary) => (
        <Card key={summary.currency + summary.key} className="shadow-none">
          <CardContent className="p-4">
            <p className="text-xs uppercase text-muted-foreground">
              {summary.title} · {summary.currency}
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{money(summary.value, summary.currency)}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/** One history column headed by a catalogue label. */
function historyColumn<Row>(
  heading: FactoryProductionMessageKey,
  cell: (row: Row) => ReactNode,
  className?: string
): DataTableColumn<Row> {
  return { id: heading, header: <FactoryProductionMessage k={heading} />, cell, className };
}

type AwardRow = Report["rows"][number];
const postedOnly = (row: AwardRow, value: string | number | null | undefined) =>
  row.status === "POSTED" ? value : "—";

const awardColumns: DataTableColumn<AwardRow>[] = [
  historyColumn("factory-production.date", (row) => row.productionDate, "whitespace-nowrap"),
  {
    ...historyColumn<AwardRow>("factory-production.worker", (row) => row.workerNameSnapshot, "min-w-[150px]"),
    phone: "title",
  },
  historyColumn("factory-production.target", (row) => row.targetBales, "tabular-nums"),
  historyColumn("factory-production.credited", (row) => row.creditedBales, "tabular-nums"),
  historyColumn("factory-production.extra", (row) => row.excessBales, "tabular-nums"),
  historyColumn("factory-production.rate", (row) => `${row.bonusPerExtraBale} ${row.currency}`, "tabular-nums"),
  historyColumn("factory-production.bonus", (row) => money(row.amount, row.currency), "font-medium tabular-nums"),
  historyColumn("factory-production.status", (row) => row.status),
  historyColumn("factory-production.paidFrom", (row) => postedOnly(row, row.paymentAccountNameSnapshot)),
  historyColumn("factory-production.voucher3", (row) =>
    postedOnly(row, row.paymentVoucherNumber || row.paymentVoucherId)
  ),
];

export function ProductionBonusHistoryAwards({ rows }: { rows: Report["rows"] }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <DataTable
      columns={awardColumns}
      rows={rows}
      rowKey={(row) => row.id}
      emptyMessage={t("factory-production.noProductionBonusAwards")}
      wrapperClassName="rounded-lg border"
    />
  );
}

type WorkerRow = Report["workers"][number];
const workerColumns: DataTableColumn<WorkerRow>[] = [
  historyColumn("factory-production.workerStatement", (row) => row.workerName),
  historyColumn("factory-production.currency", (row) => row.currency),
  historyColumn("factory-production.accepted", (row) => money(row.accepted, row.currency)),
  historyColumn("factory-production.unpaid", (row) => money(row.approvedUnpaid, row.currency)),
  historyColumn("factory-production.paid", (row) => money(row.paid, row.currency)),
  historyColumn("factory-production.pendingProposal", (row) => money(row.pendingProposed, row.currency)),
];

export function ProductionBonusHistoryWorkers({ workers }: { workers: Report["workers"] }) {
  return (
    <DataTable
      columns={workerColumns}
      rows={workers}
      rowKey={(row) => row.workerId + ":" + row.currency}
      wrapperClassName="rounded-lg border"
    />
  );
}
