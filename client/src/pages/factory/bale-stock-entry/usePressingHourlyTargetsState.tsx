// Extracted from ./PressingHourlyTargets.tsx to keep that module under the source-size cap.
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { NumericInput } from "@/components/ui/numeric-input";
import { useToast } from "@/hooks/use-toast";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translatePressingUiText } from "@/i18n/pressingUiTranslations";
import type { PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

export const ENDPOINT = "/api/factory/pressing-machines/report/hourly-targets";

export const SCHEDULE_HOURS = Array.from({ length: 10 }, (_, index) => index + 7);

export const SCHEDULE_DAYS = [
  {
    id: 1,
    day: "Monday",
    get name() {
      return factoryProductionText("factory-production.monday");
    },
    get short() {
      return factoryProductionText("factory-production.mon");
    },
  },
  {
    id: 2,
    day: "Tuesday",
    get name() {
      return factoryProductionText("factory-production.tuesday");
    },
    get short() {
      return factoryProductionText("factory-production.tue");
    },
  },
  {
    id: 3,
    day: "Wednesday",
    get name() {
      return factoryProductionText("factory-production.wednesday");
    },
    get short() {
      return factoryProductionText("factory-production.wed");
    },
  },
  {
    id: 4,
    day: "Thursday",
    get name() {
      return factoryProductionText("factory-production.thursday");
    },
    get short() {
      return factoryProductionText("factory-production.thu");
    },
  },
  {
    id: 5,
    day: "Friday",
    get name() {
      return factoryProductionText("factory-production.friday");
    },
    get short() {
      return factoryProductionText("factory-production.fri");
    },
  },
  {
    id: 6,
    day: "Saturday",
    get name() {
      return factoryProductionText("factory-production.saturday");
    },
    get short() {
      return factoryProductionText("factory-production.sat");
    },
  },
] as const;

export const scheduleHourLabel = (hour: number) =>
  String(hour).padStart(2, "0") + ":00–" + String(hour + 1).padStart(2, "0") + ":00";

type HourlyResponse = PressingHourlySnapshot;

export function localHour(iso: string): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: PRESSING_TIME_ZONE,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date(iso))
  );
}

export function hourLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: PRESSING_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "shortOffset",
  });
}

type Verdict = "off" | "zero" | "upcoming" | "progress" | "none" | "met" | "above" | "below";

export function resultStatus(kg: number, target: number, bales: number, started: boolean, complete: boolean): Verdict {
  if (target === 0) return "zero";
  if (!started) return "upcoming";
  if (!complete) return "progress";
  if (!bales) return "none";
  if (Math.abs(kg - target) < 0.001) return "met";
  return kg > target ? "above" : "below";
}

export const verdictStyle: Record<Verdict, { label: string; pill: string; bar: string }> = {
  off: {
    get label() {
      return factoryProductionText("factory-production.dayOff");
    },
    pill: "bg-muted text-muted-foreground",
    bar: "bg-muted-foreground",
  },
  zero: {
    get label() {
      return factoryProductionText("factory-production.noTarget");
    },
    pill: "bg-muted text-muted-foreground",
    bar: "bg-muted-foreground",
  },
  upcoming: {
    label: "upcoming",
    pill: "bg-muted text-muted-foreground",
    bar: "bg-muted-foreground",
  },
  progress: {
    get label() {
      return factoryProductionText("factory-production.inProgress");
    },
    pill: "bg-brand/15 text-brand-soft-foreground",
    bar: "bg-brand",
  },
  none: {
    get label() {
      return factoryProductionText("factory-production.noScans");
    },
    pill: "bg-muted text-muted-foreground",
    bar: "bg-muted-foreground",
  },
  met: {
    get label() {
      return factoryProductionText("factory-production.targetMet");
    },
    pill: "bg-success-soft text-success-soft-foreground",
    bar: "bg-success",
  },
  above: {
    label: "aboveTarget",
    pill: "bg-success-soft text-success-soft-foreground",
    bar: "bg-success",
  },
  below: { label: "belowTarget", pill: "bg-destructive-soft text-destructive-soft-foreground", bar: "bg-destructive" },
};

export function usePressingHourlyTargetsState({
  active,
  companyId,
  serverToday,
  selectedDay,
  onDayChange,
  onDataChange,
}: {
  active: boolean;
  companyId: number;
  serverToday?: string;
  selectedDay?: string;
  onDayChange?: (day: string) => void;
  onDataChange?: (data: PressingHourlySnapshot | undefined, companyId: number) => void;
}) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const { toast } = useToast();
  const { language } = useApplicationLanguage();
  const t = (key: Parameters<typeof translatePressingUiText>[0]) => translatePressingUiText(key, language);
  const [localDay, setLocalDay] = useState(serverToday || "");
  const day = selectedDay === undefined ? localDay : selectedDay;
  const setDay = onDayChange ?? setLocalDay;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingHour, setSavingHour] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleDrafts, setScheduleDrafts] = useState<Record<string, Record<string, string>>>({});
  const [selectedWeekday, setSelectedWeekday] = useState(1);
  const [savingSchedule, setSavingSchedule] = useState(false);
  useEffect(() => {
    setScheduleOpen(false);
    setScheduleDrafts({});
  }, [companyId]);
  useEffect(() => {
    if (selectedDay === undefined) setLocalDay(serverToday || "");
    setDrafts({});
  }, [companyId, serverToday, selectedDay]);
  useEffect(() => {
    setDrafts({});
  }, [day]);
  const hourly = useQuery<HourlyResponse>({
    queryKey: [ENDPOINT, companyId, day],
    enabled: active,
    queryFn: createHourlyQueryFn({ day, mt }),
    refetchInterval: active ? 30000 : false,
    refetchOnWindowFocus: false,
  });
  const data = hourly.data;
  useEffect(() => {
    onDataChange?.(data, companyId);
  }, [data, companyId, onDataChange]);
  const serverDate = data?.serverNow
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: PRESSING_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(new Date(data.serverNow))
    : [];
  const datePart = (type: string) => serverDate.find((part) => part.type === type)?.value;
  const maxDay =
    serverToday || (serverDate.length ? [datePart("year"), datePart("month"), datePart("day")].join("-") : undefined);
  const now = data ? new Date(data.serverNow).getTime() : 0;
  // Keep all ten production hours visible (including upcoming hours) so every
  // daily target can be entered in advance. DST transitions use true instants.
  const hours = [...new Set((data?.hours || []).map((row) => row.hourStart))]
    .filter((hour) => localHour(hour) >= 7 && localHour(hour) < 17)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
  const configured = (hour: string) => data?.hourlyTargetsKg?.[String(localHour(hour))];
  const baseline = (data?.workers || []).map((worker) => worker.targetKgPerHour);
  const uniformBaseline = baseline.length && baseline.every((v) => v === baseline[0]) ? baseline[0] : null;
  const targetText = (hour: string) => {
    const value = configured(hour);
    if (data?.scheduledWorkday === false && value === undefined) return "";
    return value !== undefined ? String(value) : uniformBaseline !== null ? String(uniformBaseline) : "";
  };
  const valueForHour = (hour: string) => drafts[hour] ?? targetText(hour);
  const dirty = (hour: string) => drafts[hour] !== undefined && drafts[hour] !== targetText(hour);
  return {
    configured,
    data,
    day,
    dirty,
    hourly,
    hours,
    maxDay,
    now,
    savingHour,
    savingSchedule,
    scheduleDrafts,
    scheduleOpen,
    selectedWeekday,
    setDay,
    setDrafts,
    setSavingHour,
    setSavingSchedule,
    setScheduleDrafts,
    setScheduleOpen,
    setSelectedWeekday,
    t,
    toast,
    uniformBaseline,
    valueForHour,
  };
}

export function PressingHourlyTargetsSection({
  savingSchedule,
  scheduleDrafts,
  selectedWeekday,
  setScheduleDrafts,
}: Pick<
  ReturnType<typeof usePressingHourlyTargetsState>,
  "savingSchedule" | "scheduleDrafts" | "selectedWeekday" | "setScheduleDrafts"
>) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4 sm:px-5">
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_minmax(0,115px)] sm:grid-cols-[minmax(0,1fr)_135px] gap-3 px-2 text-xs font-semibold text-muted-foreground">
        <span>
          {SCHEDULE_DAYS.find((day) => day.id === selectedWeekday)?.name} {mt("factory-production.beirutTime2")}
        </span>
        <span>{mt("factory-production.kgPerWorker2")}</span>
      </div>
      {SCHEDULE_HOURS.map((hour) => (
        <div
          key={hour}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,115px)] sm:grid-cols-[minmax(0,1fr)_135px] items-center gap-3 rounded-xl border border-border/60 bg-card/60 px-3 py-2 transition-colors focus-within:border-brand/50"
        >
          <span className="font-semibold tabular-nums text-sm">{scheduleHourLabel(hour)}</span>
          <div className="relative">
            <NumericInput
              inputMode="decimal"
              min="0"
              max="100000"
              step="0.001"
              aria-label={factoryProductionText("factory-production.targetFor", {
                day: SCHEDULE_DAYS.find((day) => day.id === selectedWeekday)?.name ?? "",
                hour: scheduleHourLabel(hour),
              })}
              className="h-11 w-full min-w-0 rounded-lg bg-background pe-9 text-end text-base font-semibold tabular-nums sm:text-sm"
              value={scheduleDrafts[String(selectedWeekday)]?.[String(hour)] ?? ""}
              disabled={savingSchedule}
              onChange={(event) =>
                setScheduleDrafts((old) => ({
                  ...old,
                  [String(selectedWeekday)]: {
                    ...old[String(selectedWeekday)],
                    [String(hour)]: event.target.value,
                  },
                }))
              }
            />
            <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted-foreground">
              KG
            </span>
          </div>
        </div>
      ))}
      <p className="pt-2 text-xs leading-relaxed text-muted-foreground">{mt("factory-production.use0KgFor")}</p>
    </div>
  );
}

export function PressingHourlyTargetsDayPicker({
  savingSchedule,
  selectedWeekday,
  setSelectedWeekday,
}: Pick<
  ReturnType<typeof usePressingHourlyTargetsState>,
  "savingSchedule" | "selectedWeekday" | "setSelectedWeekday"
>) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="shrink-0 border-b border-border/60 px-3 py-3 sm:px-5">
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-muted-foreground">
        <span>{mt("factory-production.selectADay")}</span>
        <span>{mt("factory-production.sundayOff")}</span>
      </div>
      <div
        role="radiogroup"
        aria-label={mt("factory-production.chooseWeeklyPressingSchedule")}
        className="grid grid-cols-3 gap-1.5 sm:grid-cols-6"
      >
        {SCHEDULE_DAYS.map((weekday) => (
          <button
            key={weekday.id}
            type="button"
            role="radio"
            aria-checked={selectedWeekday === weekday.id}
            aria-label={weekday.name}
            disabled={savingSchedule}
            onClick={() => setSelectedWeekday(weekday.id)}
            className={
              "min-h-11 rounded-lg border px-2 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
              (selectedWeekday === weekday.id
                ? "border-brand/60 bg-brand/15 text-brand-soft-foreground"
                : "border-border/70 bg-card/50 text-muted-foreground hover:bg-muted/80 hover:text-foreground")
            }
          >
            {weekday.short}
          </button>
        ))}
      </div>
    </div>
  );
}

function createHourlyQueryFn({ day, mt }: { day: string; mt: typeof factoryProductionText }) {
  return async () => {
    const response = await fetch(ENDPOINT + (day ? "?day=" + encodeURIComponent(day) : ""), {
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok)
      throw new Error(mt("factory-production.couldNotLoadHourly2", { status: String(response.status) }));
    return response.json() as Promise<HourlyResponse>;
  };
}
