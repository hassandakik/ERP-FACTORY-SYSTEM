import { ErrorText } from "@/components/error-help/ErrorText";
import { DataTable } from "@/components/ui/data-table";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { SupplierParentCutoverReview } from "./SupplierParentCutoverReview";
import { apiRequest } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, poimportText } from "@/i18n/catalog/poimport";

type ReviewPage = {
  sourceCompanyId: number;
  companies: Array<{ id: number; name: string }>;
  rows: Array<{
    poId: number;
    companyName: string;
    poNumber: string;
    containerNumber: string | null;
    containerStatus: string | null;
    supplierName: string | null;
    voucherDate: string | null;
    currency: string;
    baseCost: string | null;
    voucherTotal: string | null;
    siblingPoCount: number;
    lineCount: number;
    reviewCategory: string;
    transferScope: "otw-review" | "history-only" | "held";
  }>;
  nextAfterId: number | null;
};

const labels: Record<string, string> = {
  get "already-linked"() {
    return poimportText("poimport.alreadyLinkedPriorTrade");
  },
  get "possible-centralized"() {
    return poimportText("poimport.propertiesSupplierVerifyExisti");
  },
  get "evidence-review"() {
    return poimportText("poimport.originalEvidenceRequiresReview");
  },
  get "received-review"() {
    return poimportText("poimport.receivedLifecycleReview");
  },
  get "group-review"() {
    return poimportText("poimport.multiplePosOnContainer");
  },
  get "fx-review"() {
    return poimportText("poimport.currencyHistoricalFxReview");
  },
  get "charge-review"() {
    return poimportText("poimport.chargesVoucherReconciliation");
  },
  get "unreceived-review"() {
    return poimportText("poimport.unreceivedCandidatePaymentAudi");
  },
};

export function ExistingPoReviewPanel({ companyId }: { companyId: number }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const [open, setOpen] = useState(false);
  const [destination, setDestination] = useState("");
  const [cursors, setCursors] = useState([0]);
  const afterId = cursors[cursors.length - 1];
  const query = useQuery<ReviewPage>({
    queryKey: companyQueryKey(`${API}/existing-po-review`, companyId, destination, afterId),
    enabled: open && companyId > 0,
    queryFn: async () => {
      const params = new URLSearchParams({ afterId: String(afterId) });
      if (destination) params.set("destinationCompanyId", destination);
      const response = await apiRequest("GET", `${API}/existing-po-review?${params}`).catch(() => {
        throw new Error(poimportText("poimport.unableToReviewExisting"));
      });
      const result = (await response.json()) as ReviewPage;
      if (result.sourceCompanyId !== companyId) throw new Error(poimportText("poimport.companyChangedRefreshThe"));
      return result;
    },
    retry: false,
  });

  return (
    <Card data-testid="properties-existing-po-review">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>{t("poimport.existingPurchaseOrdersTransfer")}</CardTitle>
          <CardDescription>{t("poimport.readOnlyDiscoveryFor")}</CardDescription>
        </div>
        <Button variant="outline" type="button" onClick={() => setOpen((value) => !value)}>
          {open ? t("poimport.closeReview") : t("poimport.reviewExistingPos")}
        </Button>
      </CardHeader>
      {open && (
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("poimport.onlyOtwContainersMay")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm">
              {t("poimport.company")}{" "}
              <select
                className="rounded-md border border-input bg-background px-3 py-2"
                value={destination}
                onChange={(event) => {
                  setDestination(event.target.value);
                  setCursors([0]);
                }}
              >
                <option value="">{t("poimport.allAuthorizedErpCompanies")}</option>
                {(query.data?.companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="outline" type="button" onClick={() => void query.refetch()} disabled={query.isFetching}>
              {t("poimport.refresh")}
            </Button>
          </div>
          {destination && (
            <SupplierParentCutoverReview key={destination} companyId={companyId} erpCompanyId={Number(destination)} />
          )}
          {query.isPending && <p className="text-sm text-muted-foreground">{t("poimport.loadingPurchaseOrders")}</p>}
          {query.isError && (
            <ErrorText role="alert" className="text-destructive">
              {query.error.message}
            </ErrorText>
          )}
          {query.data && (
            <details className="rounded-md border p-3 space-y-3">
              <summary className="cursor-pointer font-medium text-sm">{t("poimport.detailedHistoricalPoList")}</summary>
              <div className="overflow-x-auto max-h-96">
                <DataTable
                  columns={[
                    { id: "company", header: t("poimport.company"), value: (row) => row.companyName },
                    { id: "po", header: t("poimport.poHeading"), value: (row) => row.poNumber },
                    {
                      id: "container",
                      header: t("poimport.containerStatusHeading"),
                      cell: (row) => (
                        <>
                          {row.containerNumber ?? t("poimport.unknown")}
                          <div className="text-xs text-muted-foreground">
                            {tNode("poimport.poSLines", {
                              containerStatus: row.containerStatus ?? t("poimport.unknown"),
                              siblingPoCount: row.siblingPoCount,
                              lineCount: row.lineCount,
                            })}
                          </div>
                        </>
                      ),
                    },
                    {
                      id: "supplier",
                      header: t("poimport.supplierHeading"),
                      cell: (row) => row.supplierName ?? t("poimport.unknown"),
                    },
                    { id: "voucherDate", header: t("poimport.voucherDate"), value: (row) => row.voucherDate },
                    { id: "currency", header: t("poimport.currency"), value: (row) => row.currency },
                    { id: "baseCost", header: t("poimport.poCostUsdBasis"), value: (row) => row.baseCost },
                    { id: "voucherTotal", header: t("poimport.voucherAmount"), value: (row) => row.voucherTotal },
                    {
                      id: "review",
                      header: t("poimport.review"),
                      cell: (row) =>
                        row.transferScope === "history-only"
                          ? t("poimport.keepInOriginalCompany")
                          : (labels[row.reviewCategory] ?? t("poimport.reviewRequired")),
                    },
                  ]}
                  rows={query.data.rows}
                  rowKey={(row) => row.poId}
                  emptyMessage={t("poimport.noPurchaseOrdersOn")}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">
                  {tNode("poimport.pagePoS", { count: cursors.length, count2: query.data.rows.length })}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    type="button"
                    disabled={cursors.length === 1 || query.isFetching}
                    onClick={() => setCursors((values) => values.slice(0, -1))}
                  >
                    {t("poimport.previous")}
                  </Button>
                  <Button
                    variant="outline"
                    type="button"
                    disabled={query.data.nextAfterId === null || query.isFetching}
                    onClick={() => {
                      const next = query.data?.nextAfterId;
                      if (next !== null && next !== undefined) setCursors((values) => [...values, next]);
                    }}
                  >
                    {t("poimport.next")}
                  </Button>
                </div>
              </div>
            </details>
          )}
        </CardContent>
      )}
    </Card>
  );
}
