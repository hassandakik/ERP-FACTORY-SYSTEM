import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { StatCard, type StatTone } from "@/components/StatCard";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog, daybookText } from "@/i18n/catalog/daybook";

export interface DaybookKpi {
  id: string;
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  icon: LucideIcon;
  /** Accent colour of the card. */
  tone: "count" | "value" | "active" | "optional";
  testId?: string;
}

const KPI_TONES: Record<DaybookKpi["tone"], StatTone> = {
  count: "primary",
  value: "success",
  active: "info",
  optional: "warning",
};

export function DaybookKpiStrip({
  items,
  label = daybookText("daybook.daybookOverview"),
  "data-testid": testId = "daybook-overview",
}: {
  items: readonly DaybookKpi[];
  label?: string;
  "data-testid"?: string;
}) {
  // Subscribes so the default texts above follow the language.
  useModuleTranslation(daybookCatalog);
  return (
    <section
      className={cn("grid grid-cols-2 gap-2.5 sm:gap-3", items.length === 3 ? "lg:grid-cols-3" : "xl:grid-cols-4")}
      aria-label={label}
      data-testid={testId}
    >
      {items.map(({ id, label: title, value, caption, icon, tone, testId: valueTestId }) => (
        <StatCard
          key={id}
          filled
          compact
          title={title}
          value={<span data-testid={valueTestId}>{value}</span>}
          hint={caption}
          icon={icon}
          tone={KPI_TONES[tone]}
        />
      ))}
    </section>
  );
}
