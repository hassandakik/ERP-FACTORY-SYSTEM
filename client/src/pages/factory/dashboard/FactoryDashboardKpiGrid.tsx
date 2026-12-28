/** The Factory dashboard cards. Each opens the page behind its figure when the user may see that page. */
import { CalendarCheck, Package, Trash2, Users } from "lucide-react";
import { useLocation } from "wouter";
import { FactoryKpiCard } from "@/components/FactoryKpiCard";
import { useFactoryNavigationAccess } from "@/hooks/useFactoryNavigationAccess";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
import { labelSet } from "@/i18n/labelSet";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatFixed } from "@/lib/format";
import { FACTORY_HUB_HIDDEN_TABS, FACTORY_WORKERS_HUB_TABS } from "../config/navigationPresentation";
import type { DashboardData } from "./FactoryDashboardTypes";

const WASTE_TYPE_LABEL: Record<string, string> = labelSet(
  {
    GARBAGE: "factory-production.garbage",
    WIPERS: "factory-production.wipers",
    OTHER: "factory-production.other",
  },
  factoryProductionText
);

const PAYROLL_HUB = "/factory/payroll-hub";
const INVOICING = "/factory/invoicing";
const WORKERS_SECTION_HIDDEN = FACTORY_HUB_HIDDEN_TABS[PAYROLL_HUB].workers;

export function FactoryDashboardKpiGrid({ data, date }: { data: DashboardData | undefined; date: string }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const [, navigate] = useLocation();
  const { access, canOpen } = useFactoryNavigationAccess();

  /** Opens `url`, or undefined (a plain card) when the page or one of its tabs is hidden from this user. */
  const opens = (url: string, ...hideKeys: string[]) => {
    const hidden = access?.hiddenCostFields ?? [];
    return canOpen(url) && !hideKeys.some((key) => hidden.includes(key)) ? () => navigate(url) : undefined;
  };

  const wasteHint = (data?.waste?.breakdown ?? [])
    .map((b) => `${WASTE_TYPE_LABEL[b.wasteType] ?? b.wasteType}: ${formatFixed(b.kg, 1)} kg`)
    .join(" · ");

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <FactoryKpiCard
        metric="scrap"
        icon={Trash2}
        title={t("factory-production.waste3")}
        value={`${formatFixed(data?.waste?.totalKg ?? 0, 1)} kg`}
        hint={wasteHint || undefined}
        onClick={opens(
          `/factory/intelligence/production-hub?section=waste&date=${date}`,
          "hide_tab_production_intel_waste"
        )}
        data-testid="card-stat-waste"
      />
      <FactoryKpiCard
        metric="output"
        icon={Package}
        title={t("factory-production.loadedContainers")}
        value={data?.containers?.loaded ?? 0}
        hint={t("factory-production.customerContainersFinalized")}
        onClick={opens(`${INVOICING}?tab=invoices&status=all`, FACTORY_HUB_HIDDEN_TABS[INVOICING].invoices)}
        data-testid="card-stat-loaded-containers"
      />
      <FactoryKpiCard
        metric="neutral"
        icon={Users}
        title={t("factory-production.activeWorkers")}
        value={data?.workers?.active ?? 0}
        onClick={opens(
          `${PAYROLL_HUB}?section=workers&tab=workers`,
          WORKERS_SECTION_HIDDEN,
          FACTORY_WORKERS_HUB_TABS.workers
        )}
        data-testid="card-stat-active-workers"
      />
      <FactoryKpiCard
        metric="input"
        icon={CalendarCheck}
        title={t("factory-production.attendanceToday")}
        value={data?.workers?.attendanceToday ?? 0}
        hint={t("factory-production.workersPresent")}
        onClick={opens(
          `${PAYROLL_HUB}?section=workers&tab=attendance&date=${date}`,
          WORKERS_SECTION_HIDDEN,
          FACTORY_WORKERS_HUB_TABS.attendance
        )}
        data-testid="card-stat-attendance"
      />
    </div>
  );
}
