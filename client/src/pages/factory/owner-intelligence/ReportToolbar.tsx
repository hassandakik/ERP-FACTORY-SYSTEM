import { Maximize, Minimize, RefreshCw, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { REFRESH_SECONDS } from "@shared/factoryIntelligence/requests";
import type { IntelligenceReport } from "@shared/factoryIntelligence/report";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFormatters } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { useCellFormat } from "./useCellFormat";

export function useRefreshLabel() {
  const { t } = useModuleTranslation(factoryCatalog);
  return (seconds: number) =>
    seconds === 0
      ? t("factory.ownerIntelligence.manualRefresh")
      : seconds < 60
        ? t("factory.ownerIntelligence.everyCountSeconds", { count: seconds })
        : t("factory.ownerIntelligence.everyCountMin", { count: seconds / 60 });
}

export function RefreshSelect({ value, onChange }: { value: number; onChange: (seconds: number) => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const label = useRefreshLabel();
  return (
    <Select value={String(value)} onValueChange={(next) => onChange(Number(next))}>
      <SelectTrigger
        className="h-9 w-40"
        aria-label={t("factory.ownerIntelligence.automaticRefresh")}
        data-testid="select-refresh"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {REFRESH_SECONDS.map((seconds) => (
          <SelectItem key={seconds} value={String(seconds)}>
            {label(seconds)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function FullScreenButton() {
  const { t } = useModuleTranslation(factoryCatalog);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  if (typeof document === "undefined" || !document.fullscreenEnabled) return null;
  const toggle = () =>
    void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);
  const Icon = full ? Minimize : Maximize;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={toggle}
      aria-label={full ? t("factory.ownerIntelligence.leaveFullScreen") : t("factory.ownerIntelligence.fullScreen")}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
}

type Props = {
  compact?: boolean;
  report: IntelligenceReport | undefined;
  busy: boolean;
  refreshSeconds: number;
  onRefreshSeconds: (seconds: number) => void;
  onRefresh: () => void;
  onCustomize: () => void;
  onReset: () => void;
  period: ReactNode;
  exports: ReactNode;
};

export function ReportToolbar({
  compact,
  report,
  busy,
  refreshSeconds,
  onRefreshSeconds,
  onRefresh,
  onCustomize,
  onReset,
  period,
  exports,
}: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { formatTime } = useFormatters();
  const { cell } = useCellFormat();
  return (
    <div className="space-y-2 print:hidden" data-testid="intelligence-toolbar">
      <div className="flex flex-wrap items-center gap-2">
        {period}
        <div className="flex flex-wrap items-center gap-2 lg:ms-auto">
          {!compact && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={busy}
                data-testid="button-refresh"
              >
                <RefreshCw
                  className={cn("h-4 w-4", busy && "animate-spin motion-reduce:animate-none")}
                  aria-hidden="true"
                />
                {t("factory.ownerIntelligence.refresh")}
              </Button>
              <RefreshSelect value={refreshSeconds} onChange={onRefreshSeconds} />
            </>
          )}
          {exports}
          {!compact && (
            <>
              <Button type="button" variant="outline" size="sm" onClick={onCustomize} data-testid="button-customize">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                {t("factory.ownerIntelligence.customize")}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onReset} data-testid="button-reset-filters">
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t("factory.ownerIntelligence.resetFilters")}
              </Button>
            </>
          )}
          <FullScreenButton />
        </div>
      </div>
      {report && (
        <p className="text-xs text-muted-foreground" data-testid="text-last-updated">
          {t("factory.ownerIntelligence.fromToToTimezoneLastUpdatedTime", {
            from: cell(report.period.from, "date"),
            to: cell(report.period.to, "date"),
            timezone: report.timezone,
            time: formatTime(report.generatedAt),
          })}
        </p>
      )}
    </div>
  );
}
