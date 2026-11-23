// Extracted from ./PressingHourlyTargets.tsx
import { Check, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type PressingHourlySnapshot } from "./pressing-scanner/pressingHourlyKpi";
import { hourLabel, resultStatus, verdictStyle } from "./usePressingHourlyTargetsState";
import { formatQuantity } from "@/lib/formatNumber";
import type { usePressingHourlyTargetsState } from "./usePressingHourlyTargetsState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function PressingHourlyTargetsSection3({
  t,
  data,
  hours,
  now,
  configured,
  valueForHour,
  savingHour,
  setDrafts,
  dirty,
  save,
  uniformBaseline,
}: {
  t: ReturnType<typeof usePressingHourlyTargetsState>["t"];
  data: PressingHourlySnapshot;
  hours: string[];
  now: number;
  configured: (hour: string) => number | undefined;
  valueForHour: (hour: string) => string;
  savingHour: string | null;
  setDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  dirty: (hour: string) => boolean;
  save: (hour: string) => Promise<void>;
  uniformBaseline: number | null;
}) {
  return (
    <>
      <div className="overflow-x-auto p-3 sm:p-4">
        <table className="w-full min-w-[840px] border-separate border-spacing-0 text-left text-xs">
          <thead className="text-muted-foreground">
            <tr className="bg-muted/50">
              <th scope="col" className="rounded-l-lg px-3 py-3 font-semibold">
                Hour (Beirut)
              </th>
              <th scope="col" className="w-[178px] px-3 py-3 font-semibold">
                {t("hourTargetHeader")}
              </th>
              {data.workers.map((worker) => (
                <th scope="col" key={worker.userId} className="min-w-[200px] px-3 py-3 font-semibold">
                  {worker.name}
                </th>
              ))}
              {data.workers.length === 0 && <th className="rounded-r-lg px-3 py-3">{t("noWorkersConfigured")}</th>}
            </tr>
          </thead>
          <tbody>
            {hours.map((hour) => {
              const started = new Date(hour).getTime() <= now;
              const complete = new Date(hour).getTime() + 3600000 <= now;
              const hourTarget = configured(hour);
              return (
                <tr key={hour} className="group transition-colors hover:bg-sky-500/[0.035]">
                  <th
                    scope="row"
                    className="whitespace-nowrap border-b border-border/50 px-3 py-3 font-bold tabular-nums"
                  >
                    {hourLabel(hour)}
                  </th>
                  <td className="border-b border-border/50 px-3 py-2">
                    <div className="flex items-center gap-1">
                      <div className="relative">
                        <Input
                          type="number"
                          min="0"
                          max="100000"
                          step="0.001"
                          aria-label={"Hourly target for " + hourLabel(hour)}
                          title={t("hourTargetDescription")}
                          className="h-9 w-[105px] rounded-lg border-border/80 bg-background/75 pr-8 text-right font-bold tabular-nums"
                          placeholder="Mixed"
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
                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-muted-foreground">
                          KG
                        </span>
                      </div>
                      {data.canEdit && (
                        <Button
                          type="button"
                          size="icon"
                          variant={dirty(hour) ? "default" : "ghost"}
                          className={"h-8 w-8 shrink-0 rounded-lg " + (!dirty(hour) ? "opacity-30" : "")}
                          aria-label={"Save target for " + hourLabel(hour)}
                          title={t("saveHourTarget")}
                          disabled={!dirty(hour) || savingHour !== null}
                          onClick={() => void save(hour)}
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    {hourTarget === undefined && uniformBaseline === null && (
                      <span className="text-[10px] text-muted-foreground">{t("workerDefaults")}</span>
                    )}
                  </td>
                  {data.workers.map((worker) => {
                    const row = data.hours.find((item) => item.hourStart === hour && item.userId === worker.userId);
                    const kg = Number(row?.kg || 0);
                    // Sundays without an explicit or historical target are off,
                    // not 0/850 KG misses. Existing historical Sunday targets remain visible.
                    const scheduled = data.scheduledWorkday !== false || hourTarget !== undefined;
                    const target = scheduled ? (hourTarget ?? worker.targetKgPerHour) : 0;
                    const verdict = scheduled
                      ? resultStatus(kg, target, Number(row?.bales || 0), started, complete)
                      : "off";
                    const style = verdictStyle[verdict];
                    const percent = target > 0 ? Math.round((kg / target) * 100) : 0;
                    return (
                      <td key={worker.userId} className="border-b border-border/50 px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <strong className="whitespace-nowrap tabular-nums">
                            {formatQuantity(kg)} / {scheduled ? formatQuantity(target) + " KG" : "Off"}
                          </strong>
                          <span className={"rounded-full px-2 py-1 text-[10px] font-semibold " + style.pill}>
                            {verdict === "upcoming" || verdict === "above" || verdict === "below"
                              ? t(style.label as "upcoming" | "aboveTarget" | "belowTarget")
                              : style.label}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <div
                            role="progressbar"
                            aria-label={worker.name + " at " + hourLabel(hour)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.min(100, Math.max(0, percent))}
                            className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className={"h-full rounded-full transition-all " + style.bar}
                              style={{ width: Math.min(100, Math.max(0, percent)) + "%" }}
                            />
                          </div>
                          <span className="w-9 shrink-0 text-right font-medium tabular-nums text-muted-foreground">
                            {target > 0 ? percent + "%" : "—"}
                          </span>
                        </div>
                        {complete &&
                          Number(row?.bales || 0) > 0 &&
                          verdict !== "met" &&
                          verdict !== "off" &&
                          verdict !== "zero" && (
                            <div
                              className={
                                "mt-1 text-[10px] " + (verdict === "above" ? "text-emerald-500" : "text-rose-500")
                              }
                            >
                              {formatQuantity(Math.abs(kg - target))} KG {verdict === "above" ? "over" : "short"}
                            </div>
                          )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {!hours.length && (
              <tr>
                <td colSpan={data.workers.length + 2} className="p-5 text-center text-muted-foreground">
                  {t("noProductionHours")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-3 text-xs text-muted-foreground sm:px-5">
        <span>
          <TrendingUp className="mr-1 inline h-3.5 w-3.5 text-emerald-500" />
          Green = met/above · Red = below · Blue = in progress · Grey = no scans/upcoming
        </span>
        <span>
          {data.canEdit
            ? "Edit any hour, then click ✓ to save for the selected day."
            : "Targets are set by Admin / Owner."}
        </span>
      </div>
    </>
  );
}
