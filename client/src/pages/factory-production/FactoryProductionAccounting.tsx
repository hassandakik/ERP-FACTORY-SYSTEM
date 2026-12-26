import { ErrorText } from "@/components/error-help/ErrorText";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { FactoryProductionAccountingExport } from "./FactoryProductionAccountingExport";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { FactoryProductionStockCostCard, type Audit } from "./FactoryProductionStockCostCard";
import { FactoryProductionSourceReviewCard } from "./FactoryProductionSourceReviewCard";
import { voidAsync } from "@/lib/voidAsync";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

async function load(url: string): Promise<Audit> {
  const r = await fetch(url, { credentials: "include" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || factoryBooksText("factory-books.factoryAccountingReportCouldNot"));
  return j as Audit;
}
export default function FactoryProductionAccounting() {
  useModuleTranslation(factoryBooksCatalog);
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
        title={factoryBooksText("factory-books.factoryProductionContainerAccounting")}
        subtitle={factoryBooksText("factory-books.readOnlyAccountingTraceContainers")}
      >
        {report && (
          <FactoryProductionAccountingExport
            date={date}
            show={show}
            report={report}
            section={section}
            invoices={invoices}
            containers={containers}
          />
        )}
      </PageHeader>
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-5">
          <div className="space-y-1">
            <Label htmlFor="factory-accounting-date">{factoryBooksText("factory-books.asOfSourceDate")}</Label>
            <BrowseDateNavigation value={date} onChange={setDate} scopeKey="factory-accounting">
              <Input id="factory-accounting-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </BrowseDateNavigation>
          </div>
          <Button variant="outline" onClick={voidAsync(() => query.refetch())} disabled={query.isFetching}>
            {query.isFetching
              ? factoryBooksText("factory-books.loading")
              : factoryBooksText("factory-books.refreshAccountingAudit")}
          </Button>
          <a className="rounded-md border px-3 py-2 text-sm" href={target}>
            {factoryBooksText("factory-books.openInventoryContainers")}
          </a>
        </CardContent>
      </Card>
      {query.isError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {(query.error as Error).message}
        </ErrorText>
      )}
      {query.isLoading && (
        <p className="text-sm text-muted-foreground">{factoryBooksText("factory-books.loadingFactoryAccounting")}</p>
      )}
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
              <CardTitle>{factoryBooksText("factory-books.accountingRulesProtected")}</CardTitle>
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
