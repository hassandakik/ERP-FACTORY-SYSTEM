import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu, type RowsExportSheet } from "@/components/export/RowsExportMenu";
import {
  FactoryProductionStockCostCard,
  type Container,
  type Invoice,
  type Audit,
} from "./FactoryProductionStockCostCard";
import { FactoryProductionSourceReviewCard, severityLabel } from "./FactoryProductionSourceReviewCard";
import { voidAsync } from "@/lib/voidAsync";

async function load(url: string): Promise<Audit> {
  const r = await fetch(url, { credentials: "include" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || "Factory accounting report could not be loaded");
  return j as Audit;
}
export default function FactoryProductionAccounting() {
  const [path] = useLocation();
  const factory = path.startsWith("/factory/");
  const [date, setDate] = useState("");
  const [show, setShow] = useState<"all" | "critical" | "review">("all");
  const [section, setSection] = useState<"invoices" | "containers">("invoices");
  const query = useQuery<Audit>({
    queryKey: ["/api/accounting/factory-production/audit", date],
    queryFn: () =>
      load("/api/accounting/factory-production/audit" + (date ? "?asOfDate=" + encodeURIComponent(date) : "")),
    retry: false,
  });
  const report = query.data;
  const invoices = useMemo(
    () => report?.invoices.filter((i) => show === "all" || i.severity === show) ?? [],
    [report, show]
  );
  const containers = useMemo(
    () => report?.containers.filter((i) => show === "all" || i.severity === show) ?? [],
    [report, show]
  );
  const voucher = (id: number) => (factory ? `/factory/voucher-detail/${id}` : `/voucher-detail/${id}`);
  const target = factory ? "/factory/containers-hub" : "/inventory";
  return (
    <div className="space-y-5 p-3 sm:p-5" data-testid="factory-production-accounting">
      <PageHeader
        title="Factory Production & Container Accounting"
        subtitle="Read-only accounting trace: containers → raw materials → mixes → bales → finalized invoices. Existing Factory cost and financial posting engines remain authoritative."
      >
        {report && (
          <RowsExportMenu
            title="Factory Production Accounting"
            period={{ to: date }}
            filters={[{ label: "Review status", value: show === "all" ? "All" : severityLabel(show) }]}
            sheetName="Control accounts"
            rows={Object.entries(report.valuation.ledger)}
            columns={[
              { header: "Control account", value: ([code]) => code.replaceAll("_", " ") },
              { header: "Posted GL (USD)", value: ([, item]) => item.amount, type: "number" },
              { header: "GL − cost difference", value: ([, item]) => item.difference ?? "Not comparable" },
            ]}
            extraSheets={[
              section === "invoices"
                ? ({
                    name: "Customer order invoices",
                    rows: invoices,
                    columns: [
                      { header: "Order", value: (row) => `#${row.orderId}` },
                      { header: "Invoice / container", value: (row) => row.invoiceNumber || row.containerNumber },
                      { header: "Status", value: (row) => row.status },
                      { header: "Date", value: (row) => row.invoiceDate },
                      { header: "Invoice amount", value: (row) => row.grandTotal, type: "number" },
                      {
                        header: "Invoice net",
                        value: (row) => (row.status === "FINALIZED" ? row.expectedReceivableNative : null),
                        type: "number",
                      },
                      { header: "Bale cost USD", value: (row) => row.costOfBalesUsd, type: "number" },
                      { header: "Bales", value: (row) => row.bales, type: "number" },
                      {
                        header: "Voucher",
                        value: (row) => (row.postedVoucherId ? `#${row.postedVoucherId}` : "No GL invoice"),
                      },
                      { header: "Audit", value: (row) => severityLabel(row.severity) },
                      { header: "Issues", value: (row) => row.issues.join("; ") },
                    ],
                  } satisfies RowsExportSheet<Invoice>)
                : ({
                    name: "Supplier containers",
                    rows: containers,
                    columns: [
                      { header: "Container", value: (c) => c.number },
                      { header: "Status", value: (c) => c.status },
                      { header: "Native FX", value: (c) => c.currency },
                      { header: "Rate", value: (c) => (c.rateConfirmed ? "Rate confirmed" : "Unconfirmed") },
                      { header: "Received KG", value: (c) => c.receiptKg, type: "number" },
                      { header: "Raw KG", value: (c) => c.rawReceivedKg, type: "number" },
                      { header: "Receipt USD", value: (c) => c.receiptsUsd ?? "Unverified" },
                      { header: "Raw remaining USD", value: (c) => c.rawRemainingUsd ?? "Unverified" },
                      { header: "Audit", value: (c) => severityLabel(c.severity) },
                      { header: "Issues", value: (c) => c.issues.join("; ") },
                    ],
                  } satisfies RowsExportSheet<Container>),
            ]}
            resource="erp.accounts"
            data-testid="button-export-factory-production-accounting"
          />
        )}
      </PageHeader>
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-5">
          <div className="space-y-1">
            <Label htmlFor="factory-accounting-date">As-of source date</Label>
            <BrowseDateNavigation value={date} onChange={setDate} scopeKey="factory-accounting">
              <Input id="factory-accounting-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </BrowseDateNavigation>
          </div>
          <Button variant="outline" onClick={voidAsync(() => query.refetch())} disabled={query.isFetching}>
            {query.isFetching ? "Loading…" : "Refresh accounting audit"}
          </Button>
          <a className="rounded-md border px-3 py-2 text-sm" href={target}>
            Open inventory / containers
          </a>
        </CardContent>
      </Card>
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {(query.error as Error).message}
          <ErrorHelpButton />
        </p>
      )}
      {query.isLoading && <p className="text-sm text-muted-foreground">Loading Factory accounting…</p>}
      {report && (
        <>
          <FactoryProductionStockCostCard report={report} voucher={voucher} />
          {report.warnings.map((w, i) => (
            <p key={i} className="text-sm text-muted-foreground">
              {w}
            </p>
          ))}
          <FactoryProductionSourceReviewCard
            report={report}
            section={section}
            setSection={setSection}
            show={show}
            setShow={setShow}
            invoices={invoices}
            voucher={voucher}
            containers={containers}
          />
          <Card>
            <CardHeader>
              <CardTitle>Accounting rules protected</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 break-words text-sm text-muted-foreground">
              {Object.values(report.policy).map((rule, i) => (
                <p key={i}>{rule}</p>
              ))}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
