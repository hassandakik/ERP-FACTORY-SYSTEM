import { CircleAlert, ClipboardList, DollarSign, FileCheck2, PackageCheck, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import type { DisplayRow } from "../types";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function isShippingEtaOverdue(row: DisplayRow, today: string): boolean {
  const eta = (row._trackedEta || row.eta || "").slice(0, 10);
  return Boolean(
    eta && /^\d{4}-\d{2}-\d{2}$/.test(eta) && eta < today && !row.containerArrivedDate && row.status !== "CANCELLED"
  );
}

interface ShippingDashboardOverviewProps {
  rows: DisplayRow[];
  today: string;
  dateFrom: string;
  dateTo: string;
  onDateFrom: (value: string) => void;
  onDateTo: (value: string) => void;
  onOpenInvoicing: () => void;
  allowNewOrder: boolean;
  showOrderValue: boolean;
}

function Metric({
  label,
  value,
  caption,
  icon,
  tone,
}: {
  label: string;
  value: string | number;
  caption: string;
  icon: ReactNode;
  tone: "blue" | "emerald" | "amber" | "rose" | "violet" | "cyan";
}) {
  const tones = {
    blue: ["border-blue-500/35", "bg-blue-500/15 text-blue-600 dark:text-blue-300"],
    emerald: ["border-success-soft-border", "bg-success-soft text-success-soft-foreground"],
    amber: ["border-warning-soft-border", "bg-warning-soft text-warning-soft-foreground"],
    rose: ["border-destructive-soft-border", "bg-destructive-soft text-destructive-soft-foreground"],
    violet: ["border-violet-500/35", "bg-violet-500/15 text-violet-600 dark:text-violet-300"],
    cyan: ["border-cyan-500/35", "bg-cyan-500/15 text-cyan-600 dark:text-cyan-300"],
  } as const;
  const [border, iconStyle] = tones[tone];
  return (
    <div
      className={
        "relative min-w-0 overflow-hidden rounded-xl border bg-card px-3 py-3 shadow-sm dark:bg-[hsl(var(--factory-hue)_54%_14%)] " +
        border
      }
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={"flex h-9 w-9 shrink-0 items-center justify-center rounded-lg " + iconStyle}>{icon}</span>
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium text-muted-foreground" title={label}>
            {label}
          </p>
          <p
            className="truncate text-xl font-extrabold leading-tight tracking-tight tabular-nums text-foreground"
            title={String(value)}
          >
            {value}
          </p>
        </div>
      </div>
      <p className="mt-1.5 truncate text-[10px] text-muted-foreground" title={caption}>
        {caption}
      </p>
    </div>
  );
}

/** Compact overview with only persisted/derived current shipping values. */
export function ShippingDashboardOverview({
  rows,
  today,
  dateFrom,
  dateTo,
  onDateFrom,
  onDateTo,
  onOpenInvoicing,
  allowNewOrder,
  showOrderValue,
}: ShippingDashboardOverviewProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const loading = rows.filter((row) => row.status === "LOADING").length;
  const notFinalized = rows.filter((row) => !row.finalizedDate && row.status !== "CANCELLED").length;
  const delayed = rows.filter((row) => isShippingEtaOverdue(row, today)).length;
  const withDocs = rows.filter((row) => row.documentCount > 0).length;
  const total = rows.reduce((sum, row) => {
    const amount = Number(row.grandTotal ?? 0);
    return Number.isFinite(amount) ? sum + amount : sum;
  }, 0);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-blue-500/20 bg-blue-50 p-3.5 dark:bg-[hsl(var(--factory-hue)_63%_14%)] sm:p-4">
        <div className="pointer-events-none absolute -end-6 -top-10 h-28 w-64 rounded-full bg-blue-500/10 blur-2xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-500 text-white shadow-md shadow-blue-500/20">
              <Truck className="h-6 w-6" />
            </div>
            <ShippingSection />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <ReportPeriodFilter
                value={{ fromDate: dateFrom, toDate: dateTo, preset: dateFrom || dateTo ? "custom" : "all_time" }}
                onChange={(v) => {
                  onDateFrom(v.fromDate);
                  onDateTo(v.toDate);
                }}
                data-testid="shipping-orders-period"
              />
              {(dateFrom || dateTo) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-1.5 text-xs"
                  onClick={() => {
                    onDateFrom("");
                    onDateTo("");
                  }}
                >
                  {t("factory-loading.clear")}
                </Button>
              )}
            </div>
            {allowNewOrder && (
              <Button
                className="h-10 rounded-xl bg-blue-600 px-4 text-white shadow-sm shadow-blue-500/20 hover:bg-blue-500"
                onClick={onOpenInvoicing}
                data-testid="button-shipping-open-invoicing"
              >
                <ClipboardList className="me-1.5 h-4 w-4" /> {t("factory-loading.addOrder")}
              </Button>
            )}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 2xl:grid-cols-6">
        <Metric
          label={t("factory-loading.activeOrders")}
          value={rows.length}
          caption={t("factory-loading.openShippingRecords")}
          icon={<ClipboardList className="h-5 w-5" />}
          tone="blue"
        />
        <Metric
          label={t("factory-loading.loading2")}
          value={loading}
          caption={t("factory-loading.currentlyLoading")}
          icon={<Truck className="h-5 w-5" />}
          tone="emerald"
        />
        <Metric
          label={t("factory-loading.notFinalized")}
          value={notFinalized}
          caption={t("factory-loading.orderStatusPending")}
          icon={<PackageCheck className="h-5 w-5" />}
          tone="amber"
        />
        <Metric
          label={t("factory-loading.overdueEta")}
          value={delayed}
          caption={t("factory-loading.etaPassedNotArrived")}
          icon={<CircleAlert className="h-5 w-5" />}
          tone="rose"
        />
        <Metric
          label={t("factory-loading.withDocuments")}
          value={withDocs}
          caption={t("factory-loading.atLeastOneUploaded")}
          icon={<FileCheck2 className="h-5 w-5" />}
          tone="violet"
        />
        {showOrderValue && <ShippingOrderValue total={total} />}
      </div>
    </div>
  );
}

function ShippingSection() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="min-w-0">
      <SectionHeading>{t("factory-loading.shipping")}</SectionHeading>
      <p className="text-xs text-muted-foreground sm:text-sm">{t("factory-loading.trackOrdersContainersAnd")}</p>
    </div>
  );
}

function ShippingOrderValue({ total }: { total: number }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const projection = useUsdReportProjection();
  return (
    <Metric
      label={t("factory-loading.totalOrderValue")}
      value={formatProjectedUsd(projection, total, 0)}
      caption={t("factory-loading.sumOfListedOrder", { currencyCode: String(projection.currencyCode) })}
      icon={<DollarSign className="h-5 w-5" />}
      tone="cyan"
    />
  );
}
