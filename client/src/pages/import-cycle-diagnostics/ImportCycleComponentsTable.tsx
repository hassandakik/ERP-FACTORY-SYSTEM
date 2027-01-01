import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { erpInterfaceLabelsCatalog } from "@/i18n/catalog/erp-interface-labels";
import { importCycleDiagnosticsCatalog } from "@/i18n/catalog/import-cycle-diagnostics";
import type { componentConfig, ImportCycleData } from "./importCycleDiagnosticsTypes";

type ComponentConfig = (typeof componentConfig)[number];

/** Which way a component moves the balance; components outside the formula move nothing. */
function EffectIcon({ sign, excluded }: { sign: ComponentConfig["sign"]; excluded: boolean }) {
  if (excluded) return <Minus className="h-3.5 w-3.5 text-muted-foreground" />;
  if (sign === "+") return <TrendingUp className="h-3.5 w-3.5 text-success-soft-foreground" />;
  return <TrendingDown className="h-3.5 w-3.5 text-destructive-soft-foreground" />;
}

/** Name and value of each balance component. The card above names the list, so the headings are for screen readers. */
export function ImportCycleComponentsTable({
  rows,
  components,
  amountClass,
  excluded = false,
  formatAmount,
}: {
  rows: ComponentConfig[];
  components: ImportCycleData["components"];
  amountClass: string;
  excluded?: boolean;
  formatAmount: (value: number) => string;
}) {
  const { t } = useModuleTranslation(importCycleDiagnosticsCatalog);
  const { t: label } = useModuleTranslation(erpInterfaceLabelsCatalog);
  return (
    <DataTable
      rows={rows}
      rowKey={(config) => config.key}
      className="[&_thead]:sr-only"
      rowProps={(config) => ({
        className: excluded ? "opacity-60" : "hover:bg-muted/30",
        "data-testid": `${excluded ? "excluded" : "component"}-row-${config.key}`,
      })}
      columns={[
        {
          id: "effect",
          header: "",
          label: label("erp-interface-labels.type"),
          phone: "subtitle",
          className: "w-6 ps-4",
          cell: (config) => <EffectIcon sign={config.sign} excluded={excluded} />,
        },
        {
          id: "name",
          header: "",
          label: t("import-cycle-diagnostics.balanceComponents"),
          phone: "title",
          className: "text-sm",
          cell: (config) => config.label,
        },
        {
          id: "amount",
          header: "",
          label: label("erp-interface-labels.amount"),
          numeric: true,
          className: `pe-4 font-mono text-sm ${amountClass}`,
          cell: (config) => formatAmount(components[config.key as keyof typeof components] || 0),
        },
      ]}
    />
  );
}
