import { pressingHourRow } from "./pressingHourIndex";
// Extracted from ./PressingHourlyTargetsTable.tsx: the target input cell and the per-worker result cell of one hour.
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { type PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";
import { hourLabel, resultStatus, verdictStyle } from "./usePressingHourlyTargetsState";
import { formatQuantity } from "@/lib/format";
import type { usePressingHourlyTargetsState } from "./usePressingHourlyTargetsState";
import type { Dispatch, SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type Translate = ReturnType<typeof usePressingHourlyTargetsState>["t"];
type Worker = PressingHourlySnapshot["workers"][number];
type Verdict = ReturnType<typeof resultStatus> | "off";

export interface HourTargetEditing {
  valueForHour: (hour: string) => string;
  savingHour: string | null;
  setDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  dirty: (hour: string) => boolean;
  save: (hour: string) => Promise<void>;
  uniformBaseline: number | null;
}

export function HourTargetCell({
  t,
  data,
  hour,
  hourTarget,
  editing,
}: {
  t: Translate;
  data: PressingHourlySnapshot;
  hour: string;
  hourTarget: number | undefined;
  editing: HourTargetEditing;
}) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const { valueForHour, savingHour, setDrafts, dirty, save, uniformBaseline } = editing;
  return (
    <td data-mobile-cell="wide" className="border-b border-border/50 px-3 py-2">
      <div className="flex w-full min-w-0 items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <NumericInput
            min="0"
            max="100000"
            step="0.001"
            aria-label={mt("factory-production.hourlyTargetFor", { hourLabel: String(hourLabel(hour)) })}
            title={t("hourTargetDescription")}
            className="h-11 w-full min-w-0 rounded-lg border-border/80 bg-background pe-9 text-end text-base font-semibold tabular-nums sm:text-sm"
            placeholder={mt("factory-production.mixed")}
            value={valueForHour(hour)}
            readOnly={!data.canEdit}
            disabled={savingHour === hour}
            onChange={(event) => setDrafts((current) => ({ ...current, [hour]: event.target.value }))}
            onKeyDown={(event) => {
              if (event.key === "Enter" && dirty(hour)) void save(hour);
              if (event.key === "Escape")
                setDrafts((current) => {
                  const next = { ...current };
                  delete next[hour];
                  return next;
                });
            }}
          />
          <span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
            KG
          </span>
        </div>
        {data.canEdit && (
          <Button
            type="button"
            size="icon"
            variant={dirty(hour) ? "default" : "ghost"}
            className={cn("h-11 w-11 shrink-0", !dirty(hour) && "opacity-30")}
            aria-label={mt("factory-production.saveTargetFor", { hourLabel: String(hourLabel(hour)) })}
            title={t("saveHourTarget")}
            disabled={!dirty(hour) || savingHour !== null}
            onClick={() => void save(hour)}
          >
            <Check className="h-4 w-4" />
          </Button>
        )}
      </div>
      {hourTarget === undefined && uniformBaseline === null && (
        <span className="text-xs text-muted-foreground">{t("workerDefaults")}</span>
      )}
    </td>
  );
}

/** One worker's KG, target and verdict for one hour. */
function workerHourResult(
  data: PressingHourlySnapshot,
  worker: Worker,
  hour: string,
  hourTarget: number | undefined,
  timing: { started: boolean; complete: boolean }
) {
  const row = pressingHourRow(data.hours, hour, worker.userId);
  const kg = Number(row?.kg || 0);
  const bales = Number(row?.bales || 0);
  // Sundays without an explicit or historical target are off,
  // not 0/850 KG misses. Existing historical Sunday targets remain visible.
  const scheduled = data.scheduledWorkday !== false || hourTarget !== undefined;
  const target = scheduled ? (hourTarget ?? worker.targetKgPerHour) : 0;
  const verdict: Verdict = scheduled ? resultStatus(kg, target, bales, timing.started, timing.complete) : "off";
  const percent = target > 0 ? Math.round((kg / target) * 100) : 0;
  return { kg, bales, scheduled, target, verdict, percent };
}

function VerdictPill({ verdict, t }: { verdict: Verdict; t: Translate }) {
  const style = verdictStyle[verdict];
  return (
    <span className={"rounded-md px-2 py-1 text-xs font-semibold " + style.pill}>
      {verdict === "upcoming" || verdict === "above" || verdict === "below"
        ? t(style.label as "upcoming" | "aboveTarget" | "belowTarget")
        : style.label}
    </span>
  );
}

function HourShortfallNote({
  complete,
  bales,
  verdict,
  kg,
  target,
}: {
  complete: boolean;
  bales: number;
  verdict: Verdict;
  kg: number;
  target: number;
}) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  if (!(complete && bales > 0 && verdict !== "met" && verdict !== "off" && verdict !== "zero")) return null;
  return (
    <div
      className={
        "mt-1 text-xs " + (verdict === "above" ? "text-success-soft-foreground" : "text-destructive-soft-foreground")
      }
    >
      {formatQuantity(Math.abs(kg - target))} KG{" "}
      {verdict === "above" ? mt("factory-production.over") : mt("factory-production.short")}
    </div>
  );
}

export function WorkerHourCell({
  t,
  data,
  worker,
  hour,
  hourTarget,
  timing,
}: {
  t: Translate;
  data: PressingHourlySnapshot;
  worker: Worker;
  hour: string;
  hourTarget: number | undefined;
  timing: { started: boolean; complete: boolean };
}) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const { kg, bales, scheduled, target, verdict, percent } = workerHourResult(data, worker, hour, hourTarget, timing);
  const style = verdictStyle[verdict];
  return (
    <td data-mobile-cell="wide" className="border-b border-border/50 px-3 py-2.5">
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
        <strong className="break-words text-sm font-semibold tabular-nums">
          {formatQuantity(kg)} / {scheduled ? `${formatQuantity(target)} KG` : mt("factory-production.off")}
        </strong>
        <VerdictPill verdict={verdict} t={t} />
      </div>
      <div className="mt-2 flex w-full min-w-0 items-center gap-2">
        <div
          role="progressbar"
          aria-label={mt("factory-production.at", { name: String(worker.name), hourLabel: String(hourLabel(hour)) })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.max(0, percent))}
          className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={"h-full rounded-full transition-all " + style.bar}
            style={{ width: Math.min(100, Math.max(0, percent)) + "%" }}
          />
        </div>
        <span className="min-w-9 shrink-0 text-end font-medium tabular-nums text-muted-foreground">
          {target > 0 ? percent + "%" : "—"}
        </span>
      </div>
      <HourShortfallNote complete={timing.complete} bales={bales} verdict={verdict} kg={kg} target={target} />
    </td>
  );
}
