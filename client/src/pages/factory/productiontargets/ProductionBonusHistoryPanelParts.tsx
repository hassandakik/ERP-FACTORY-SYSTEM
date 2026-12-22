import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ProductionTargetBonusReport, ProductionTargetBonusStatus } from "@shared/productionTargetBonusReporting";
import { labelled } from "../shared/factoryA11yProps";
import { formatNumber } from "@/lib/format/numbers";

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
            label="Production from"
            value={props.start}
            onChange={props.setStart}
            testId="bonus-report-from"
          />
          <HistoryDateFilter
            label="Production through"
            value={props.end}
            onChange={props.setEnd}
            testId="bonus-report-to"
          />
        </div>
      </BrowseRangeNavigation>
      <HistorySelectFilter
        label="Worker statement"
        testId="bonus-report-worker"
        value={props.worker}
        onChange={props.setWorker}
        allLabel="All workers"
        options={workerOptions(props.rows)}
      />
      <HistorySelectFilter
        label="Review/payment status"
        testId="bonus-report-status"
        value={props.status}
        onChange={props.setStatus}
        allLabel="All statuses"
        options={statuses.map((item) => [item, item])}
      />
    </div>
  );
}

const summaryCards = (summary: Report["currencies"][number]) => [
  { key: "accepted", title: "Accepted", value: summary.accepted, currency: summary.currency },
  { key: "unpaid", title: "Approved · unpaid", value: summary.approvedUnpaid, currency: summary.currency },
  { key: "paid", title: "Posted · paid", value: summary.paid, currency: summary.currency },
  { key: "pending", title: "Pending proposal", value: summary.pendingProposed, currency: summary.currency },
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

function HistoryHead({ columns }: { columns: string[] }) {
  return (
    <TableHeader>
      <TableRow>
        {columns.map((column) => (
          <TableHead key={column}>{column}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

const awardColumns = [
  "Date",
  "Worker",
  "Target",
  "Credited",
  "Extra",
  "Rate",
  "Bonus",
  "Status",
  "Paid from",
  "Voucher",
];
const postedOnly = (row: Report["rows"][number], value: string | number | null | undefined) =>
  row.status === "POSTED" ? value : "—";

function HistoryAwardRow({ row }: { row: Report["rows"][number] }) {
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap">{row.productionDate}</TableCell>
      <TableCell className="min-w-[150px]">{row.workerNameSnapshot}</TableCell>
      <TableCell className="tabular-nums">{row.targetBales}</TableCell>
      <TableCell className="tabular-nums">{row.creditedBales}</TableCell>
      <TableCell className="tabular-nums">{row.excessBales}</TableCell>
      <TableCell className="tabular-nums">
        {row.bonusPerExtraBale} {row.currency}
      </TableCell>
      <TableCell className="font-medium tabular-nums">{money(row.amount, row.currency)}</TableCell>
      <TableCell>{row.status}</TableCell>
      <TableCell>{postedOnly(row, row.paymentAccountNameSnapshot)}</TableCell>
      <TableCell>{postedOnly(row, row.paymentVoucherNumber || row.paymentVoucherId)}</TableCell>
    </TableRow>
  );
}

export function ProductionBonusHistoryAwards({ rows }: { rows: Report["rows"] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table mobileLayout="cards">
        <HistoryHead columns={awardColumns} />
        <TableBody>
          {rows.map((row) => (
            <HistoryAwardRow key={row.id} row={row} />
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={10} className="py-8 text-center text-muted-foreground">
                No production bonus awards match these dates and filters.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

const workerColumns = ["Worker statement", "Currency", "Accepted", "Unpaid", "Paid", "Pending proposal"];

export function ProductionBonusHistoryWorkers({ workers }: { workers: Report["workers"] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table mobileLayout="cards">
        <HistoryHead columns={workerColumns} />
        <TableBody>
          {workers.map((row) => (
            <TableRow key={row.workerId + ":" + row.currency}>
              <TableCell>{row.workerName}</TableCell>
              <TableCell>{row.currency}</TableCell>
              <TableCell>{money(row.accepted, row.currency)}</TableCell>
              <TableCell>{money(row.approvedUnpaid, row.currency)}</TableCell>
              <TableCell>{money(row.paid, row.currency)}</TableCell>
              <TableCell>{money(row.pendingProposed, row.currency)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
