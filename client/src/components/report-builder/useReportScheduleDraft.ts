import { useState } from "react";
import {
  createScheduleSchema,
  updateScheduleSchema,
  setScheduleEnabledSchema,
  type ScheduleRecurrence,
} from "@shared/reportBuilder/scheduleCommands";
import type { z } from "zod";
import type { ReportDeliveryUiAdapter } from "./useReportDeliveryData";
import type { ReportPanelWork } from "./useReportPanelWork";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

export interface ScheduleSummary {
  id: string;
  templateId: string;
  versionId: string;
  name: string;
  timezone: string;
  recurrence: ScheduleRecurrence;
  enabled: boolean;
  nextRunAt: string | null;
  updatedAt: string;
}
export interface ReportScheduleAdapter {
  list(input: {
    templateId: string;
    after?: string;
    limit: number;
  }): Promise<{ items: ScheduleSummary[]; next: string | null }>;
  create(input: z.output<typeof createScheduleSchema>): Promise<ScheduleSummary>;
  update(input: z.output<typeof updateScheduleSchema>): Promise<ScheduleSummary>;
  setEnabled(input: z.output<typeof setScheduleEnabledSchema>): Promise<ScheduleSummary>;
}

export type SchedulePanelProps = {
  templateId: string;
  versionId: string;
  published: boolean;
  adapter: ReportScheduleAdapter;
  disabled: boolean;
  deliveryAdapter?: ReportDeliveryUiAdapter;
};

export function useScheduleDraft() {
  const [editing, setEditing] = useState<ScheduleSummary | null>(null);
  const [name, setName] = useState("");
  const [zone, setZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [frequency, setFrequency] = useState<ScheduleRecurrence["frequency"]>("daily");
  const [time, setTime] = useState("08:00");
  const [weekdays, setWeekdays] = useState<number[]>([1]);
  const [monthDay, setMonthDay] = useState("1");
  function edit(s: ScheduleSummary) {
    setEditing(s);
    setName(s.name);
    setZone(s.timezone);
    setFrequency(s.recurrence.frequency);
    setTime(s.recurrence.time);
    if (s.recurrence.frequency === "weekly") setWeekdays(s.recurrence.weekdays);
    if (s.recurrence.frequency === "monthly") setMonthDay(String(s.recurrence.day));
  }
  function reset() {
    setEditing(null);
    setName("");
  }
  return {
    editing,
    name,
    setName,
    zone,
    setZone,
    frequency,
    setFrequency,
    time,
    setTime,
    weekdays,
    setWeekdays,
    monthDay,
    setMonthDay,
    edit,
    reset,
  };
}
export type Draft = ReturnType<typeof useScheduleDraft>;

export function useScheduleList(props: SchedulePanelProps, panel: ReportPanelWork) {
  const [rows, setRows] = useState<ScheduleSummary[]>([]);
  const [next, setNext] = useState<string | null>(null);
  async function refresh(after?: string) {
    const result = await props.adapter.list({ templateId: props.templateId, after, limit: 50 });
    if (result.items.length > 50 || result.items.some((s) => s.templateId !== props.templateId))
      throw Error(reportBuilderText("report-builder.invalidScheduleResponse"));
    if (panel.alive.current) {
      setRows(result.items);
      setNext(result.next);
    }
  }
  return { rows, next, refresh };
}
export type ScheduleList = ReturnType<typeof useScheduleList>;

function draftRecurrence(draft: Draft): ScheduleRecurrence {
  const { frequency, time, weekdays, monthDay } = draft;
  if (frequency === "daily") return { frequency, time };
  if (frequency === "weekly") return { frequency, time, weekdays };
  return { frequency, time, day: monthDay === "last" ? "last" : Number(monthDay) };
}

export async function saveDraft(props: SchedulePanelProps, draft: Draft, list: ScheduleList, panel: ReportPanelWork) {
  const { editing, name, zone } = draft;
  if (!props.published && !editing) throw Error(reportBuilderText("report-builder.publishedVersionRequired"));
  const base = {
    templateId: props.templateId,
    versionId: editing?.versionId ?? props.versionId,
    name,
    timezone: zone,
    recurrence: draftRecurrence(draft),
  };
  const result = editing
    ? await props.adapter.update(
        updateScheduleSchema.parse({ ...base, scheduleId: editing.id, expectedUpdatedAt: editing.updatedAt })
      )
    : await props.adapter.create(createScheduleSchema.parse(base));
  if (result.templateId !== props.templateId || result.enabled)
    throw Error(reportBuilderText("report-builder.unexpectedScheduleResponse"));
  if (panel.alive.current) {
    draft.reset();
    panel.setNotice(reportBuilderText("report-builder.disabledScheduleSavedEnable"));
  }
  await list.refresh();
}
