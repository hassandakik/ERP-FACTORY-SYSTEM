// Extracted from ./PressingHourlyTargets.tsx
import { TrendingUp } from "lucide-react";
import { type PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";
import { hourLabel } from "./usePressingHourlyTargetsState";
import { HourTargetCell, WorkerHourCell } from "./PressingHourlyTargetCells";
import type { usePressingHourlyTargetsState } from "./usePressingHourlyTargetsState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

type Translate = ReturnType<typeof usePressingHourlyTargetsState>["t"];

function HourlyTargetsTableHead({ t, data }: { t: Translate; data: PressingHourlySnapshot }) {
  return (
    <thead className="text-muted-foreground">
      <tr className="bg-muted/50">
        <th scope="col" className="rounded-s-lg px-3 py-3 font-semibold">
          Hour (Beirut)
        </th>
        <th scope="col" className="w-[200px] px-3 py-3 font-semibold">
          {t("hourTargetHeader")}
        </th>
        {data.workers.map((worker) => (
          <th scope="col" key={worker.userId} className="min-w-[220px] px-3 py-3 font-semibold">
            {worker.name}
          </th>
        ))}
        {data.workers.length === 0 && <th className="rounded-e-lg px-3 py-3">{t("noWorkersConfigured")}</th>}
      </tr>
    </thead>
  );
}

function HourlyTargetsLegend({ canEdit }: { canEdit: PressingHourlySnapshot["canEdit"] }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-3 text-xs text-muted-foreground sm:px-5">
      <span>
        <TrendingUp className="me-1 inline h-3.5 w-3.5 text-success-soft-foreground" />
        Green = met/above · Red = below · Blue = in progress · Grey = no scans/upcoming
      </span>
      <span>
        {canEdit ? "Edit any hour, then click ✓ to save for the selected day." : "Targets are set by Admin / Owner."}
      </span>
    </div>
  );
}

export function PressingHourlyTargetsTable({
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
  const editing = { valueForHour, savingHour, setDrafts, dirty, save, uniformBaseline };
  return (
    <>
      <div
        className="min-w-0 overflow-x-auto p-3 sm:p-4"
        role="region"
        aria-label="Hourly KG targets by worker"
        tabIndex={0}
      >
        <MobileCardsTable className="w-full min-w-[880px] border-separate border-spacing-0 text-start text-sm">
          <HourlyTargetsTableHead t={t} data={data} />
          <tbody>
            {hours.map((hour) => {
              const started = new Date(hour).getTime() <= now;
              const complete = new Date(hour).getTime() + 3600000 <= now;
              const hourTarget = configured(hour);
              return (
                <tr key={hour} className="group transition-colors hover:bg-muted/40">
                  <th
                    scope="row"
                    data-mobile-cell="title"
                    className="whitespace-nowrap border-b border-border/50 px-3 py-3 font-bold tabular-nums"
                  >
                    {hourLabel(hour)}
                  </th>
                  <HourTargetCell t={t} data={data} hour={hour} hourTarget={hourTarget} editing={editing} />
                  {data.workers.map((worker) => (
                    <WorkerHourCell
                      key={worker.userId}
                      t={t}
                      data={data}
                      worker={worker}
                      hour={hour}
                      hourTarget={hourTarget}
                      timing={{ started, complete }}
                    />
                  ))}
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
        </MobileCardsTable>
      </div>
      <HourlyTargetsLegend canEdit={data.canEdit} />
    </>
  );
}
