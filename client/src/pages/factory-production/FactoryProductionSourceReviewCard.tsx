// Extracted from ./FactoryProductionAccounting.tsx
import { codeLabel } from "@/components/CodeLabel";
import { labelSet } from "@/i18n/labelSet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Label } from "@/components/ui/label";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { type Severity, type Container, type Invoice, type Audit } from "./FactoryProductionStockCostCard";
import { factoryBooksText } from "@/i18n/catalog/factory-books";

export function severityLabel(s: Severity) {
  return s === "clear"
    ? factoryBooksText("factory-books.noFlaggedIssues")
    : s === "critical"
      ? factoryBooksText("factory-books.criticalReview")
      : s === "review"
        ? factoryBooksText("factory-books.reviewRequired")
        : factoryBooksText("factory-books.expected");
}

const STAT_LABELS: Readonly<Record<string, string>> = labelSet(
  {
    containers: "factory-books.containers",
    invoices: "factory-books.invoices",
    unfinalized: "factory-books.unfinalized",
    missingFinalizedInvoices: "factory-books.missingFinalizedInvoices",
    prematureCustomerPostings: "factory-books.prematureCustomerPostings",
    unverifiedContainerCosts: "factory-books.unverifiedContainerCosts",
    unvaluedStock: "factory-books.unvaluedStock",
    critical: "factory-books.critical",
    review: "factory-books.review",
  },
  factoryBooksText
);

function statLabel(s: string) {
  return STAT_LABELS[s] ?? codeLabel(s);
}

function invoiceColumns(voucher: (id: number) => string): DataTableColumn<Invoice>[] {
  return [
    {
      id: "order",
      header: factoryBooksText("factory-books.orderContainer"),
      cell: (row) => (
        <>
          #{row.orderId}
          <div className="text-xs text-muted-foreground">{row.invoiceNumber || row.containerNumber || "—"}</div>
        </>
      ),
    },
    {
      id: "status",
      header: factoryBooksText("factory-books.statusDate"),
      cell: (row) => (
        <>
          {row.status}
          <div className="text-xs text-muted-foreground">{row.invoiceDate}</div>
        </>
      ),
    },
    {
      id: "amount",
      header: factoryBooksText("factory-books.invoiceAmount"),
      numeric: true,
      cell: (row) => (
        <>
          {row.grandTotal}
          {row.status === "FINALIZED" && (
            <div className="text-xs text-muted-foreground">
              {factoryBooksText("factory-books.invoiceNet", { amount: row.expectedReceivableNative ?? "" })}
            </div>
          )}
        </>
      ),
    },
    {
      id: "cost",
      header: factoryBooksText("factory-books.baleCostUsd"),
      numeric: true,
      cell: (row) => (
        <>
          {row.costOfBalesUsd}
          <div className="text-xs text-muted-foreground">
            {factoryBooksText("factory-books.bales", { count: row.bales })}
          </div>
        </>
      ),
    },
    {
      id: "voucher",
      header: factoryBooksText("factory-books.voucher"),
      cell: (row) =>
        row.postedVoucherId ? (
          <a className="underline" href={voucher(row.postedVoucherId)}>
            #{row.postedVoucherId}
          </a>
        ) : (
          <span className="text-xs text-muted-foreground">{factoryBooksText("factory-books.noGlInvoice")}</span>
        ),
    },
    {
      id: "audit",
      header: factoryBooksText("factory-books.audit"),
      cell: (row) => (
        <>
          <span className={row.severity === "critical" ? "text-destructive" : "text-muted-foreground"}>
            {severityLabel(row.severity)}
          </span>
          {row.issues.map((msg, i) => (
            <div key={i} className="text-xs">
              {msg}
            </div>
          ))}
        </>
      ),
    },
  ];
}

const containerColumns = (): DataTableColumn<Container>[] => [
  {
    id: "container",
    header: factoryBooksText("factory-books.container2"),
    cell: (c) => (
      <>
        {c.number}
        <div className="text-xs text-muted-foreground">{c.status}</div>
      </>
    ),
  },
  {
    id: "fx",
    header: factoryBooksText("factory-books.nativeFx"),
    cell: (c) => (
      <>
        {c.currency}
        <div className="text-xs">
          {c.rateConfirmed
            ? factoryBooksText("factory-books.rateConfirmed")
            : factoryBooksText("factory-books.unconfirmed")}
        </div>
      </>
    ),
  },
  {
    id: "kg",
    header: factoryBooksText("factory-books.receivedKg"),
    numeric: true,
    cell: (c) => (
      <>
        {c.receiptKg}
        <div className="text-xs text-muted-foreground">
          {factoryBooksText("factory-books.raw", { kg: c.rawReceivedKg ?? "" })}
        </div>
      </>
    ),
  },
  {
    id: "receipt",
    header: factoryBooksText("factory-books.receiptUsd"),
    numeric: true,
    cell: (c) => c.receiptsUsd ?? factoryBooksText("factory-books.unverified"),
  },
  {
    id: "remaining",
    header: factoryBooksText("factory-books.rawRemainingUsd"),
    numeric: true,
    cell: (c) => c.rawRemainingUsd ?? factoryBooksText("factory-books.unverified"),
  },
  {
    id: "audit",
    header: factoryBooksText("factory-books.audit"),
    cell: (row) => (
      <>
        <span className={row.severity === "critical" ? "text-destructive" : "text-muted-foreground"}>
          {severityLabel(row.severity)}
        </span>
        {row.issues.map((msg, i) => (
          <div key={i} className="text-xs">
            {msg}
          </div>
        ))}
      </>
    ),
  },
];

export function FactoryProductionSourceReviewCard({
  report,
  section,
  setSection,
  show,
  setShow,
  invoices,
  voucher,
  containers,
}: {
  report: Audit;
  section: "invoices" | "containers";
  setSection: Dispatch<SetStateAction<"invoices" | "containers">>;
  show: "review" | "critical" | "all";
  setShow: Dispatch<SetStateAction<"review" | "critical" | "all">>;
  invoices: Invoice[];
  voucher: (id: number) => string;
  containers: Container[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{factoryBooksText("factory-books.accountingSourceReview")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Object.entries(report.summary)
            .filter(([k]) => k !== "truncated")
            .map(([k, v]) => (
              <div key={k}>
                <p className="text-xs text-muted-foreground">{statLabel(k)}</p>
                <p className="text-lg font-semibold tabular-nums">{v}</p>
              </div>
            ))}
        </div>
        {report.summary.truncated && (
          <p className="text-sm text-destructive">{factoryBooksText("factory-books.onlyTheLatest200Containers")}</p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label>{factoryBooksText("factory-books.source")}</Label>
            <Select value={section} onValueChange={(value) => setSection(value as "invoices" | "containers")}>
              <SelectTrigger className="h-9 w-auto text-sm" aria-label={factoryBooksText("factory-books.source")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="invoices">{factoryBooksText("factory-books.customerOrderInvoices")}</SelectItem>
                <SelectItem value="containers">
                  {factoryBooksText("factory-books.supplierContainersAndReceipts")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{factoryBooksText("factory-books.reviewStatus")}</Label>
            <Select value={show} onValueChange={(value) => setShow(value as "all" | "critical" | "review")}>
              <SelectTrigger className="h-9 w-auto text-sm" aria-label={factoryBooksText("factory-books.reviewStatus")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{factoryBooksText("factory-books.all")}</SelectItem>
                <SelectItem value="critical">{factoryBooksText("factory-books.criticalReview")}</SelectItem>
                <SelectItem value="review">{factoryBooksText("factory-books.needsReview")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {section === "invoices" ? (
          <DataTable
            maxHeight="var(--workspace-table-max-height)"
            emptyMessage={factoryBooksText("factory-books.noOrdersMatchTheseFilters")}
            columns={invoiceColumns(voucher)}
            rows={invoices}
            rowKey={(row) => row.orderId}
            rowProps={() => ({ className: "align-top" })}
          />
        ) : (
          <DataTableTable containers={containers} />
        )}
      </CardContent>
    </Card>
  );
}

function DataTableTable({ containers }: { containers: Container[] }) {
  return (
    <DataTable
      maxHeight="var(--workspace-table-max-height)"
      emptyMessage={factoryBooksText("factory-books.noContainersMatchTheseFilters")}
      columns={containerColumns()}
      rows={containers}
      rowKey={(c) => c.id}
      rowProps={() => ({ className: "align-top" })}
    />
  );
}
