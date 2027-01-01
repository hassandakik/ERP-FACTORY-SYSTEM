import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
// Extracted from ./FactoryShippingContainers.tsx
import { DataTable } from "@/components/ui/data-table";
import type { FactoryShippingContainersModel } from "./FactoryShippingContainersModel";
import { shippingContainerColumns } from "./shippingContainerColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function FactoryShippingContainersTable({ m }: { m: FactoryShippingContainersModel }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const isPhone = useErpPhoneLayout();
  return (
    <DataTable
      columns={shippingContainerColumns({
        m,
        t,
        pinned: !isPhone,
        renderCost: (value) => <ShippingCostAmount value={value} />,
      })}
      rows={m.visibleRows}
      rowKey={(r) => r.id}
      rowProps={(r) => ({
        className: "border-border/40 hover:bg-brand/[0.035]/[0.055]",
        "data-testid": `row-record-${r.id}`,
      })}
      loading={m.isLoading}
      loadingMessage={t("factory-production.loading")}
      emptyMessage={
        m.allDisplayRows.length === 0
          ? t("factory-production.noActiveRecords")
          : t("factory-production.noRecordsMatchThe")
      }
      className="text-xs md:min-w-[1100px] [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:h-9 [&_th]:px-2.5 [&_th]:py-1.5"
      wrapperClassName="overflow-x-auto"
    />
  );
}

function ShippingCostAmount({ value }: { value: string | number | null }) {
  const projection = useUsdReportProjection();
  return (
    <span className="whitespace-nowrap tabular-nums">
      {formatProjectedUsd(projection, value, 0, projection.currencyCode === "USD" ? 3 : 2)}
    </span>
  );
}
