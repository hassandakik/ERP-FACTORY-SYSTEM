// Extracted from ./FactoryProductionAccounting.tsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Label } from "@/components/ui/label";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { type Severity, type Container, type Invoice, type Audit } from "./FactoryProductionStockCostCard";

export function severityLabel(s: Severity) {
  return s === "clear"
    ? "No flagged issues"
    : s === "critical"
      ? "Critical review"
      : s === "review"
        ? "Review required"
        : "Expected";
}

function statLabel(s: string) {
  return s.replace(/([A-Z])/g, " $1").trim();
}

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
        <CardTitle>Accounting source review</CardTitle>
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
          <p className="text-sm text-destructive">
            Only the latest 200 containers and orders are shown. Older source documents have not been reviewed in this
            view.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label>Source</Label>
            <Select value={section} onValueChange={(value) => setSection(value as "invoices" | "containers")}>
              <SelectTrigger className="h-9 w-auto text-sm" aria-label="Source">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="invoices">Customer order invoices</SelectItem>
                <SelectItem value="containers">Supplier containers and receipts</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Review status</Label>
            <Select value={show} onValueChange={(value) => setShow(value as "all" | "critical" | "review")}>
              <SelectTrigger className="h-9 w-auto text-sm" aria-label="Review status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="critical">Critical review</SelectItem>
                <SelectItem value="review">Needs review</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {section === "invoices" ? (
          <DataTable
            maxHeight="650px"
            emptyMessage="No orders match these filters."
            columns={[
              {
                id: "order",
                header: "Order / container",
                cell: (row) => (
                  <>
                    #{row.orderId}
                    <div className="text-xs text-muted-foreground">
                      {row.invoiceNumber || row.containerNumber || "—"}
                    </div>
                  </>
                ),
              },
              {
                id: "status",
                header: "Status / date",
                cell: (row) => (
                  <>
                    {row.status}
                    <div className="text-xs text-muted-foreground">{row.invoiceDate}</div>
                  </>
                ),
              },
              {
                id: "amount",
                header: "Invoice amount",
                numeric: true,
                cell: (row) => (
                  <>
                    {row.grandTotal}
                    {row.status === "FINALIZED" && (
                      <div className="text-xs text-muted-foreground">Invoice net: {row.expectedReceivableNative}</div>
                    )}
                  </>
                ),
              },
              {
                id: "cost",
                header: "Bale cost USD",
                numeric: true,
                cell: (row) => (
                  <>
                    {row.costOfBalesUsd}
                    <div className="text-xs text-muted-foreground">{row.bales} bales</div>
                  </>
                ),
              },
              {
                id: "voucher",
                header: "Voucher",
                cell: (row) =>
                  row.postedVoucherId ? (
                    <a className="underline" href={voucher(row.postedVoucherId)}>
                      #{row.postedVoucherId}
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">No GL invoice</span>
                  ),
              },
              {
                id: "audit",
                header: "Audit",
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
            ]}
            rows={invoices}
            rowKey={(row) => row.orderId}
            rowProps={() => ({ className: "align-top" })}
          />
        ) : (
          <DataTable
            maxHeight="650px"
            emptyMessage="No containers match these filters."
            columns={[
              {
                id: "container",
                header: "Container",
                cell: (c) => (
                  <>
                    {c.number}
                    <div className="text-xs text-muted-foreground">{c.status}</div>
                  </>
                ),
              },
              {
                id: "fx",
                header: "Native FX",
                cell: (c) => (
                  <>
                    {c.currency}
                    <div className="text-xs">{c.rateConfirmed ? "Rate confirmed" : "Unconfirmed"}</div>
                  </>
                ),
              },
              {
                id: "kg",
                header: "Received KG",
                numeric: true,
                cell: (c) => (
                  <>
                    {c.receiptKg}
                    <div className="text-xs text-muted-foreground">Raw {c.rawReceivedKg}</div>
                  </>
                ),
              },
              { id: "receipt", header: "Receipt USD", numeric: true, cell: (c) => c.receiptsUsd ?? "Unverified" },
              {
                id: "remaining",
                header: "Raw remaining USD",
                numeric: true,
                cell: (c) => c.rawRemainingUsd ?? "Unverified",
              },
              {
                id: "audit",
                header: "Audit",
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
            ]}
            rows={containers}
            rowKey={(c) => c.id}
            rowProps={() => ({ className: "align-top" })}
          />
        )}
      </CardContent>
    </Card>
  );
}
