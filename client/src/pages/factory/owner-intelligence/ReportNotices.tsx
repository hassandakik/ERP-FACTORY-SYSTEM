import { AlertTriangle, CircleAlert, Info } from "lucide-react";
import { Link } from "wouter";
import type { OwnerAlert, ReportWarning, Severity } from "@shared/factoryIntelligence/report";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { useCellFormat } from "./useCellFormat";

const STYLE: Record<Severity, { icon: typeof Info; tone: string; badge: "destructive" | "warning" | "info" }> = {
  critical: {
    icon: CircleAlert,
    tone: "text-destructive",
    badge: "destructive",
  },
  warning: { icon: AlertTriangle, tone: "text-warning-soft-foreground", badge: "warning" },
  info: { icon: Info, tone: "text-info-soft-foreground", badge: "info" },
};

export function ReportWarnings({ warnings }: { warnings: readonly ReportWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="space-y-1 rounded-lg border bg-card p-3 text-sm" data-testid="intelligence-warnings">
      {warnings.map((warning) => {
        const { icon: Icon, tone } = STYLE[warning.severity];
        return (
          <li key={warning.code} className="flex flex-nowrap! items-start gap-2">
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone)} aria-hidden="true" />
            <bdi className="min-w-0">{warning.message}</bdi>
          </li>
        );
      })}
    </ul>
  );
}

export function AlertList({ alerts }: { alerts: readonly OwnerAlert[] }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { cell } = useCellFormat();
  const names: Record<Severity, string> = {
    critical: t("factory.ownerIntelligence.critical"),
    warning: t("factory.ownerIntelligence.warning"),
    info: t("factory.ownerIntelligence.information"),
  };
  if (alerts.length === 0)
    return <p className="text-sm text-muted-foreground">{t("factory.ownerIntelligence.noAlertsForThisPeriod")}</p>;
  return (
    <ul className="divide-y" data-testid="owner-alerts">
      {alerts.map((alert) => {
        const { icon: Icon, tone, badge } = STYLE[alert.severity];
        return (
          <li key={alert.id} className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone)} aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium">
                <bdi>{alert.title}</bdi>
              </p>
              <p className="text-muted-foreground">
                <bdi>{alert.explanation}</bdi>
              </p>
            </div>
            <Badge variant={badge}>{names[alert.severity]}</Badge>
            <span className="text-xs text-muted-foreground">{cell(alert.date, "date")}</span>
            <Link href={alert.href} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
              {t("factory.ownerIntelligence.investigate")}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
