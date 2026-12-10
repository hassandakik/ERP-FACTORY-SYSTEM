// Extracted from ./FactoryProductionAccounting.tsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { type Severity, type Container, type Invoice, type Audit } from "./FactoryProductionStockCostCard";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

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
          <div className="max-h-[650px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
            <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-2">Order / container</th>
                  <th className="p-2">Status / date</th>
                  <th className="p-2 text-right">Invoice amount</th>
                  <th className="p-2 text-right">Bale cost USD</th>
                  <th className="p-2">Voucher</th>
                  <th className="p-2">Audit</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((row) => (
                  <tr key={row.orderId} className="border-b align-top">
                    <td className="p-2">
                      #{row.orderId}
                      <div className="text-xs text-muted-foreground">
                        {row.invoiceNumber || row.containerNumber || "—"}
                      </div>
                    </td>
                    <td className="p-2">
                      {row.status}
                      <div className="text-xs text-muted-foreground">{row.invoiceDate}</div>
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {row.grandTotal}
                      {row.status === "FINALIZED" && (
                        <div className="text-xs text-muted-foreground">Invoice net: {row.expectedReceivableNative}</div>
                      )}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {row.costOfBalesUsd}
                      <div className="text-xs text-muted-foreground">{row.bales} bales</div>
                    </td>
                    <td className="p-2">
                      {row.postedVoucherId ? (
                        <a className="underline" href={voucher(row.postedVoucherId)}>
                          #{row.postedVoucherId}
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">No GL invoice</span>
                      )}
                    </td>
                    <td className="p-2">
                      <span className={row.severity === "critical" ? "text-destructive" : "text-muted-foreground"}>
                        {severityLabel(row.severity)}
                      </span>
                      {row.issues.map((msg, i) => (
                        <div key={i} className="text-xs">
                          {msg}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </MobileCardsTable>
            {!invoices.length && <p className="p-3 text-sm text-muted-foreground">No orders match these filters.</p>}
          </div>
        ) : (
          <div className="max-h-[650px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
            <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-2">Container</th>
                  <th className="p-2">Native FX</th>
                  <th className="p-2 text-right">Received KG</th>
                  <th className="p-2 text-right">Receipt USD</th>
                  <th className="p-2 text-right">Raw remaining USD</th>
                  <th className="p-2">Audit</th>
                </tr>
              </thead>
              <tbody>
                {containers.map((c) => (
                  <tr key={c.id} className="border-b align-top">
                    <td className="p-2">
                      {c.number}
                      <div className="text-xs text-muted-foreground">{c.status}</div>
                    </td>
                    <td className="p-2">
                      {c.currency}
                      <div className="text-xs">{c.rateConfirmed ? "Rate confirmed" : "Unconfirmed"}</div>
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {c.receiptKg}
                      <div className="text-xs text-muted-foreground">Raw {c.rawReceivedKg}</div>
                    </td>
                    <td className="p-2 text-right tabular-nums">{c.receiptsUsd ?? "Unverified"}</td>
                    <td className="p-2 text-right tabular-nums">{c.rawRemainingUsd ?? "Unverified"}</td>
                    <td className="p-2">
                      <span className={c.severity === "critical" ? "text-destructive" : "text-muted-foreground"}>
                        {severityLabel(c.severity)}
                      </span>
                      {c.issues.map((issue, i) => (
                        <div key={i} className="text-xs">
                          {issue}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </MobileCardsTable>
            {!containers.length && (
              <p className="p-3 text-sm text-muted-foreground">No containers match these filters.</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
