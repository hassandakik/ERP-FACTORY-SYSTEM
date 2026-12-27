import { labelSet } from "@/i18n/labelSet";
import type { DataTableColumn } from "@/components/ui/data-table";
import { formatFixed } from "@/lib/format";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChevronDown, ChevronUp, Ship, TrendingUp, TrendingDown, Boxes } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";

import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { FactoryDashboardKpiGrid } from "./FactoryDashboardKpiGrid";
import { FactoryKpiCard } from "@/components/FactoryKpiCard";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import type { DashboardData, KpiData, Container } from "./FactoryDashboardTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factoryProductionCatalog,
  factoryProductionText,
  FactoryProductionMessage,
} from "@/i18n/catalog/factory-production";

type DashboardRow = {
  id: number;
  baleCode: string;
  productName: string;
  category: string;
  weightKg: string;
  pressedAt: string;
  status: string;
  quantity: number;
};

const STATUS_ORDER = ["PENDING", "IN_TRANSIT", "ARRIVED", "OFFLOADED", "PARTIALLY_RECEIVED", "RECEIVED"];
const STATUS_LABEL: Record<string, string> = labelSet(
  {
    PENDING: "factory-production.pending",
    IN_TRANSIT: "factory-production.pending",
    ARRIVED: "factory-production.pending",
    OFFLOADED: "factory-production.offloaded",
    PARTIALLY_RECEIVED: "factory-production.pending",
    RECEIVED: "factory-production.pending",
  },
  factoryProductionText
);
const STATUS_ACTIVE = new Set(["PENDING", "IN_TRANSIT", "ARRIVED", "RECEIVED"]);

function CollapsiblePane({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div style={{ display: open ? undefined : "none" }} className="border-t mt-3 pt-3">
      {children}
    </div>
  );
}

const FACTORY_DASHBOARD_DASHBOARD_COLUMNS: DataTableColumn<Container>[] = [
  {
    id: "container",
    header: <FactoryProductionMessage k="factory-production.container3" />,
    className: "font-mono text-sm font-medium",
    cell: (c) => c.containerNumber,
  },
  {
    id: "supplier",
    header: <FactoryProductionMessage k="factory-production.supplier" />,
    className: "text-sm",
    cell: (c) => c.supplierName || "—",
  },
  {
    id: "status",
    header: <FactoryProductionMessage k="factory-production.status" />,
    cell: (c) => <StatusBadge status={c.status.toLowerCase()} label={STATUS_LABEL[c.status] || c.status} />,
  },
  {
    id: "origin",
    header: <FactoryProductionMessage k="factory-production.origin" />,
    className: "text-sm text-muted-foreground",
    cell: (c) => c.origin || "—",
  },
  {
    id: "kg",
    header: "KG",
    numeric: true,
    className: "font-mono text-sm",
    cell: (c) => formatFixed(c.totalKg, 0),
  },
  {
    id: "arrival",
    header: <FactoryProductionMessage k="factory-production.arrival" />,
    className: "text-sm text-muted-foreground",
    cell: (c) => c.arrivalDate || "—",
  },
];

const DASHBOARD_COLUMNS: DataTableColumn<DashboardRow>[] = [
  {
    id: "category",
    header: <FactoryProductionMessage k="factory-production.category" />,
    className: "text-sm text-muted-foreground",
    phone: "field",
    cell: (b) => b.category || "—",
  },
  {
    id: "product",
    header: <FactoryProductionMessage k="factory-production.product" />,
    className: "text-sm",
    phone: "title",
    cell: (b) => b.productName || "—",
  },
  {
    id: "bales",
    header: <FactoryProductionMessage k="factory-production.bales8" />,
    numeric: true,
    className: "font-mono text-sm",
    cell: (b) => b.quantity ?? 1,
  },
  {
    id: "kg",
    header: "KG",
    numeric: true,
    className: "font-mono text-sm",
    cell: (b) => formatFixed(b.weightKg, 2),
  },
];

export default function FactoryDashboard() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const today = toIsoLocalDate(new Date());
  const [date, setDate] = useState(today);
  const [showBalesPane, setShowBalesPane] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery<DashboardData>({
    queryKey: companyQueryKey("/api/factory/dashboard", selectedCompany?.id, date),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(`/api/factory/dashboard?date=${date}`);
      if (!res.ok) throw new Error(t("factory-production.failedToLoadDashboard"));
      return res.json();
    },
  });

  const { data: kpis } = useQuery<KpiData>({
    queryKey: companyQueryKey("/api/factory/dashboard-kpis", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const { data: containers } = useQuery<Container[]>({
    queryKey: companyQueryKey(API.factory.containers.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const containersOtw = getContainersOtw(containers);

  const renderCollapsiblePane = () => (
    <SectionCard
      icon={Boxes}
      title={t("factory-production.totalBalesPressed")}
      description={t("factory-production.balesKgTotal", {
        balesPressedToday: String(kpis?.balesPressedToday ?? 0),
        totalBaleWeightToday: String(formatFixed(kpis?.totalBaleWeightToday ?? 0, 1)),
      })}
      actions={
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setShowBalesPane((v) => !v)}
          data-testid="button-toggle-bales-pane"
          aria-label={showBalesPane ? t("factory-production.hideBaleDetails") : t("factory-production.showBaleDetails")}
        >
          {showBalesPane ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
        </Button>
      }
      data-testid="section-bales-pressed"
    >
      <div className="text-3xl font-semibold tabular-nums" data-testid="text-total-bales-pressed">
        {kpis?.balesPressedToday ?? 0}
      </div>
      <CollapsiblePane open={showBalesPane}>
        {!kpis?.balesDetail || kpis.balesDetail.length === 0 ? (
          <EmptyState title={t("factory-production.noBalesPressedToday")} />
        ) : (
          <div className="max-h-64 overflow-y-auto">
            <DataTable
              columns={DASHBOARD_COLUMNS}
              rows={kpis.balesDetail}
              rowKey={(b, i) => b.id ?? i}
              rowProps={(b, i) => ({ "data-testid": `row-bale-${b.id ?? i}` })}
              data-testid="dashboard-recent-production-table"
            />
          </div>
        )}
      </CollapsiblePane>
    </SectionCard>
  );
  return (
    <div>
      <PageHeader
        title={t("factory-production.factoryDashboard")}
        subtitle={t("factory-production.productionOverviewAndOperation")}
      >
        <div className="space-y-1">
          <Label htmlFor="factory-dashboard-date" className="text-xs text-muted-foreground">
            {t("factory-production.date")}
          </Label>
          <BrowseDateNavigation value={date} onChange={setDate} scopeKey="factory-dashboard">
            <Input
              id="factory-dashboard-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-44"
              data-testid="input-date"
            />
          </BrowseDateNavigation>
        </div>
      </PageHeader>

      {isLoading ? (
        <LoadingSkeleton variant="kpi-grid" rows={4} />
      ) : isError && !data ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-production.tryAgain")} />
      ) : (
        <div className="space-y-6">
          {/* KPI grid — unified factory grammar */}
          <FactoryDashboardKpiGrid data={data} date={date} />

          {/* Container OTW */}
          <SectionCard
            icon={Ship}
            title={t("factory-production.containerOtw")}
            actions={
              <Badge variant="outline">{tNode("factory-production.active", { count: containersOtw.length })}</Badge>
            }
            data-testid="section-container-otw"
          >
            {containersOtw.length === 0 ? (
              <EmptyState title={t("factory-production.noContainersCurrentlyIn")} />
            ) : (
              <div className="overflow-x-auto">
                <DataTable
                  columns={FACTORY_DASHBOARD_DASHBOARD_COLUMNS}
                  rows={containersOtw}
                  rowKey={(c) => c.id}
                  rowProps={(c) => ({ "data-testid": `row-container-otw-${c.id}` })}
                  data-testid="dashboard-containers-otw-table"
                />
              </div>
            )}
          </SectionCard>
          {/* Total Bales Pressed */}
          {renderCollapsiblePane()}

          {/* Stock Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FactoryKpiCard
              metric="input"
              icon={TrendingUp}
              title={t("factory-production.openingStock")}
              value={`${formatFixed(kpis?.openingStockKg ?? 0, 1)} kg`}
              data-testid="card-stat-opening-stock"
            />
            <FactoryKpiCard
              metric="output"
              icon={TrendingDown}
              title={t("factory-production.closingStock")}
              value={`${formatFixed(kpis?.closingStockKg ?? 0, 1)} kg`}
              data-testid="card-stat-closing-stock"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function getContainersOtw(containers: Container[] | undefined) {
  return (containers || [])
    .filter((c) => STATUS_ACTIVE.has(c.status))
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
}
