import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createScheduleSchema,
  updateScheduleSchema,
  setScheduleEnabledSchema,
  type ScheduleRecurrence,
} from "@shared/reportBuilder/scheduleCommands";
import type { z } from "zod";
import { ReportDeliveryPanel, type ReportDeliveryUiAdapter } from "./ReportDeliveryPanel";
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
export function ReportSchedulePanel({
  templateId,
  versionId,
  published,
  adapter,
  disabled,
  deliveryAdapter,
}: {
  templateId: string;
  versionId: string;
  published: boolean;
  adapter: ReportScheduleAdapter;
  disabled: boolean;
  deliveryAdapter?: ReportDeliveryUiAdapter;
}) {
  const [rows, setRows] = useState<ScheduleSummary[]>([]),
    [next, setNext] = useState<string | null>(null);
  const [editing, setEditing] = useState<ScheduleSummary | null>(null);
  const [name, setName] = useState(""),
    [zone, setZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [frequency, setFrequency] = useState<ScheduleRecurrence["frequency"]>("daily"),
    [time, setTime] = useState("08:00");
  const [weekdays, setWeekdays] = useState<number[]>([1]),
    [monthDay, setMonthDay] = useState("1");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const alive = useRef(true),
    locked = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function work(fn: () => Promise<void>) {
    if (disabled || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch {
      if (alive.current) setError("Schedule request failed. Refresh before retrying.");
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function refresh(after?: string) {
    const result = await adapter.list({ templateId, after, limit: 50 });
    if (result.items.length > 50 || result.items.some((s) => s.templateId !== templateId))
      throw Error("Invalid schedule response");
    if (alive.current) {
      setRows(result.items);
      setNext(result.next);
    }
  }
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
  function save() {
    void work(async () => {
      if (!published && !editing) throw Error("Published version required");
      const recurrence =
        frequency === "daily"
          ? { frequency, time }
          : frequency === "weekly"
            ? { frequency, time, weekdays }
            : { frequency, time, day: monthDay === "last" ? "last" : Number(monthDay) };
      const base = { templateId, versionId: editing?.versionId ?? versionId, name, timezone: zone, recurrence };
      const result = editing
        ? await adapter.update(
            updateScheduleSchema.parse({ ...base, scheduleId: editing.id, expectedUpdatedAt: editing.updatedAt })
          )
        : await adapter.create(createScheduleSchema.parse(base));
      if (result.templateId !== templateId || result.enabled) throw Error("Unexpected schedule response");
      if (alive.current) {
        reset();
        setNotice("Disabled schedule saved. Enable it explicitly when ready.");
      }
      await refresh();
    });
  }
  return (
    <section aria-label="Report schedules" className="space-y-3 rounded border p-3">
      <h3 className="font-medium">Report schedules</h3>
      <p className="text-sm text-muted-foreground">
        Schedules use their pinned published version. New schedules start disabled. Recipients must be approved and
        delivery must be enabled by the server.
      </p>
      <fieldset disabled={disabled || busy} className="space-y-3">
        <Button type="button" variant="outline" onClick={() => void work(() => refresh())}>
          Refresh schedules
        </Button>
        {next && (
          <Button type="button" variant="outline" onClick={() => void work(() => refresh(next))}>
            Next schedules
          </Button>
        )}
        {rows.map((s) => (
          <div key={s.id} className="space-y-1 rounded border p-2 text-sm">
            <p className="font-medium">
              {s.name} · {s.enabled ? "Enabled" : "Disabled"}
            </p>
            <p>
              {s.recurrence.frequency} · {s.recurrence.time} · {s.timezone}
            </p>
            <p className="break-all text-xs">Version: {s.versionId}</p>
            {s.nextRunAt && <p>Next occurrence: {s.nextRunAt} (UTC instant)</p>}
            <Button type="button" size="sm" variant="outline" disabled={s.enabled} onClick={() => edit(s)}>
              Edit
            </Button>{" "}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void work(async () => {
                  await adapter.setEnabled(
                    setScheduleEnabledSchema.parse({
                      templateId,
                      scheduleId: s.id,
                      expectedUpdatedAt: s.updatedAt,
                      enabled: !s.enabled,
                    })
                  );
                  reset();
                  await refresh();
                })
              }
            >
              {s.enabled ? "Pause" : "Enable"}
            </Button>
            {deliveryAdapter && (
              <details>
                <summary>Configure WhatsApp recipients</summary>
                <ReportDeliveryPanel
                  key={s.id + ":" + s.updatedAt}
                  adapter={deliveryAdapter}
                  target={{
                    kind: "schedule",
                    templateId,
                    scheduleId: s.id,
                    updatedAt: s.updatedAt,
                    enabled: s.enabled,
                  }}
                  disabled={disabled || busy}
                  onScheduleChanged={() => void work(() => refresh())}
                />
              </details>
            )}
          </div>
        ))}
        {(published || editing) && (
          <div className="space-y-2 border-t pt-3">
            <p className="font-medium">{editing ? "Edit disabled schedule" : "Create disabled schedule"}</p>
            <label className="block">
              Schedule name
              <Input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block">
              Time zone
              <Input value={zone} maxLength={100} onChange={(e) => setZone(e.target.value)} />
            </label>
            <label className="block">
              Frequency
              <select
                className="block w-full rounded border bg-background p-2"
                value={frequency}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "daily" || v === "weekly" || v === "monthly") setFrequency(v);
                }}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
            <label className="block">
              Local time
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            {frequency === "weekly" && (
              <div className="flex flex-wrap gap-2">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
                  <label key={day}>
                    <input
                      type="checkbox"
                      checked={weekdays.includes(i)}
                      onChange={(e) =>
                        setWeekdays(e.target.checked ? [...weekdays, i] : weekdays.filter((v) => v !== i))
                      }
                    />{" "}
                    {day}
                  </label>
                ))}
              </div>
            )}
            {frequency === "monthly" && (
              <label>
                Day
                <select
                  className="block w-full rounded border bg-background p-2"
                  value={monthDay}
                  onChange={(e) => setMonthDay(e.target.value)}
                >
                  {Array.from({ length: 31 }, (_, i) => (
                    <option key={i + 1}>{i + 1}</option>
                  ))}
                  <option value="last">Last day of month</option>
                </select>
              </label>
            )}
            <Button type="button" disabled={!name.trim() || !time || !zone.trim()} onClick={save}>
              Save disabled schedule
            </Button>
            {editing && (
              <Button type="button" variant="ghost" onClick={reset}>
                Cancel edit
              </Button>
            )}
          </div>
        )}
      </fieldset>
      {busy && <p role="status">Working…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
