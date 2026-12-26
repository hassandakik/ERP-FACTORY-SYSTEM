import { formatQuantity } from "@/lib/format";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { ErrorState } from "@/components/ui/page-state";
import { useQuery } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";

import type { BaleProductHistoryResponse } from "./types";
import { BACK_BUTTON } from "./historyA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

// ── Main bale-product history page (monthly overview) ────────────────────────
export function FactoryBaleProductHistory() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const mhd = useFactoryMhdView();
  const params = useParams();
  const [, navigate] = useLocation();
  useEscapeToParent();

  const productId = params.productId || "0";
  const locationId = params.locationId || "0";
  const year = params.year || String(new Date().getFullYear());

  const backPath = "/factory/production";

  const { data, isLoading, isError, refetch } = useQuery<BaleProductHistoryResponse>({
    queryKey: ["/api/factory/bale-product-history", productId, locationId, year],
    queryFn: async () => {
      const response = await fetch(`/api/factory/bale-product-history/${productId}/${locationId}/${year}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(t("factory-production.failedToFetch"));
      return response.json();
    },
    enabled: parseInt(productId) > 0 && parseInt(locationId) > 0,
  });

  if (isLoading) {
    return (
      <div className="w-full min-w-0 max-w-full p-3 sm:p-6 space-y-6">
        <Skeleton className="h-8 w-64" data-testid="skeleton-title" />
        <Skeleton className="h-[400px] w-full" data-testid="skeleton-table" />
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="w-full min-w-0 max-w-full p-3 sm:p-6">
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-production.tryAgain")} />
      </div>
    );
  }

  const monthlyData = data?.monthlyData || [];
  const grandTotal = data?.grandTotal;
  const product = data?.product;

  const chartData = monthlyData.map((m) => ({
    month: m.monthName.slice(0, 3),
    "In Stock": m.balesIn,
    Out: m.balesOut,
  }));
  const renderProductHistoryHeader = () => (
    <PageHeader
      title={mhd.nameFor(product?.articleCode, product?.name || "Bale Product History")}
      subtitle={`${product?.articleCode || ""} · ${year}`}
    >
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={() => navigate(`/factory/bale-product-history/${productId}/${locationId}/${year}/all`)}
        data-testid="button-show-all-months"
      >
        {t("factory-production.showAllMonths")}
      </Button>
      <RowsExportMenu
        title={t("factory-production.history2", {
          articleCode: String(product?.articleCode || t("factory-production.baleProduct")),
          year: String(year),
        })}
        sheetName={t("factory-production.monthlyHistory")}
        rows={monthlyData}
        columns={[
          { header: t("factory-production.month"), value: (m) => m.monthName },
          { header: t("factory-production.balesIn"), value: (m) => m.balesIn, type: "number" },
          { header: t("factory-production.balesOut"), value: (m) => m.balesOut, type: "number" },
          { header: t("factory-production.weightKg"), value: (m) => m.totalWeight, type: "number" },
        ]}
        footer={
          grandTotal
            ? [t("factory-production.grandTotal"), grandTotal.balesIn, grandTotal.balesOut, grandTotal.totalWeight]
            : undefined
        }
        resource="factory.bales"
      />
    </PageHeader>
  );
  return (
    <div className="w-full min-w-0 max-w-full p-3 sm:p-6 space-y-4 sm:space-y-6" data-page-back-scope>
      <div className="flex w-full items-start gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate(backPath)} {...BACK_BUTTON}>
          <ArrowLeft className="h-5 w-5 rtl:-scale-x-100" />
        </Button>
        <div className="min-w-0 flex-1">{renderProductHistoryHeader()}</div>
      </div>

      {grandTotal && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Card>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm text-muted-foreground">{uiLabel("totalBales")}</div>
              <div className="text-2xl font-bold" data-testid="text-total-bales">
                {grandTotal.baleCount}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm text-muted-foreground">{uiLabel("totalWeight")}</div>
              <div className="text-2xl font-bold">
                {tNode("factory-production.kg3", { totalWeight: formatQuantity(grandTotal.totalWeight) })}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm text-muted-foreground">{t("factory-production.inStock")}</div>
              <div className="text-2xl font-bold text-success-soft-foreground">{grandTotal.balesIn}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm text-muted-foreground">{t("factory-production.out")}</div>
              <div className="text-2xl font-bold text-warning-soft-foreground">{grandTotal.balesOut}</div>
            </CardContent>
          </Card>
        </div>
      )}

      {chartData.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t("factory-production.monthlyMovement")}</CardTitle>
          </CardHeader>
          <CardContent>
            <InStockSection chartData={chartData} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-4">
          <Table mobileLayout="cards">
            <BalesInTableHeader />
            <TableBody>
              {monthlyData.map((m) => (
                <TableRow
                  key={m.month}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() =>
                    navigate(`/factory/bale-product-history/${productId}/${locationId}/${year}/${m.month}`)
                  }
                  data-testid={`row-month-${m.month}`}
                >
                  <TableCell>{m.monthName}</TableCell>
                  <TableCell className="text-end font-mono">{m.balesIn}</TableCell>
                  <TableCell className="text-end font-mono">{m.balesOut}</TableCell>
                  <TableCell className="text-end font-mono">{formatQuantity(m.totalWeight)}</TableCell>
                </TableRow>
              ))}
              {grandTotal && (
                <TableRow className="font-bold border-t-2" data-testid="row-grand-total">
                  <TableCell>{uiLabel("grandTotal")}</TableCell>
                  <TableCell className="text-end font-mono" data-testid="text-total-bales-in">
                    {grandTotal.balesIn}
                  </TableCell>
                  <TableCell className="text-end font-mono">{grandTotal.balesOut}</TableCell>
                  <TableCell className="text-end font-mono">{formatQuantity(grandTotal.totalWeight)}</TableCell>
                </TableRow>
              )}
              {monthlyData.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                    {tNode("factory-production.noDataFor", { year })}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function BalesInTableHeader() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{uiLabel("month")}</TableHead>
        <TableHead className="text-end">{t("factory-production.balesIn")}</TableHead>
        <TableHead className="text-end">{t("factory-production.balesOut")}</TableHead>
        <TableHead className="text-end">{t("factory-production.weightKg")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function InStockSection({ chartData }: { chartData: { month: string; "In Stock": number; Out: number }[] }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={chartData}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="month" />
        <YAxis />
        <Tooltip />
        <Legend />
        <Bar name={t("factory-production.inStock")} dataKey="In Stock" fill="#10b981" />
        <Bar name={t("factory-production.out")} dataKey="Out" fill="#f59e0b" />
      </BarChart>
    </ResponsiveContainer>
  );
}
