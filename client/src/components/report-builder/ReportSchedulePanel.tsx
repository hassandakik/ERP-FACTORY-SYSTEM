import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setScheduleEnabledSchema } from "@shared/reportBuilder/scheduleCommands";
import { ReportDeliveryPanel } from "./ReportDeliveryPanel";
import { useReportPanelWork, type ReportPanelWork } from "./useReportPanelWork";
import {
  saveDraft,
  useScheduleDraft,
  useScheduleList,
  type Draft,
  type ScheduleList,
  type SchedulePanelProps,
  type ScheduleSummary,
} from "./useReportScheduleDraft";

export type { ReportScheduleAdapter } from "./useReportScheduleDraft";

type Props = SchedulePanelProps;

function ScheduleRow({
  row,
  props,
  draft,
  list,
  panel,
}: {
  row: ScheduleSummary;
  props: Props;
  draft: Draft;
  list: ScheduleList;
  panel: ReportPanelWork;
}) {
  const { templateId, adapter, deliveryAdapter, disabled } = props;
  function toggle() {
    void panel.work(async () => {
      await adapter.setEnabled(
        setScheduleEnabledSchema.parse({
          templateId,
          scheduleId: row.id,
          expectedUpdatedAt: row.updatedAt,
          enabled: !row.enabled,
        })
      );
      draft.reset();
      await list.refresh();
    });
  }
  return (
    <div className="space-y-1 rounded border p-2 text-sm">
      <p className="font-medium">
        {row.name} · {row.enabled ? "Enabled" : "Disabled"}
      </p>
      <p>
        {row.recurrence.frequency} · {row.recurrence.time} · {row.timezone}
      </p>
      <p className="break-all text-xs">Version: {row.versionId}</p>
      {row.nextRunAt && <p>Next occurrence: {row.nextRunAt} (UTC instant)</p>}
      <Button type="button" size="sm" variant="outline" disabled={row.enabled} onClick={() => draft.edit(row)}>
        Edit
      </Button>{" "}
      <Button type="button" size="sm" variant="outline" onClick={toggle}>
        {row.enabled ? "Pause" : "Enable"}
      </Button>
      {deliveryAdapter && (
        <details>
          <summary>Configure WhatsApp recipients</summary>
          <ReportDeliveryPanel
            key={row.id + ":" + row.updatedAt}
            adapter={deliveryAdapter}
            target={{
              kind: "schedule",
              templateId,
              scheduleId: row.id,
              updatedAt: row.updatedAt,
              enabled: row.enabled,
            }}
            disabled={disabled || panel.busy}
            onScheduleChanged={() => void panel.work(() => list.refresh())}
          />
        </details>
      )}
    </div>
  );
}

function RecurrenceFields({ draft }: { draft: Draft }) {
  return (
    <>
      <label className="block">
        Frequency
        <select
          className="block w-full rounded border bg-background p-2"
          value={draft.frequency}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "daily" || v === "weekly" || v === "monthly") draft.setFrequency(v);
          }}
        >
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
      </label>
      <label className="block">
        Local time
        <Input type="time" value={draft.time} onChange={(e) => draft.setTime(e.target.value)} />
      </label>
      {draft.frequency === "weekly" && (
        <div className="flex flex-wrap gap-2">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
            <label key={day}>
              <input
                type="checkbox"
                checked={draft.weekdays.includes(i)}
                onChange={(e) =>
                  draft.setWeekdays((previous) =>
                    e.target.checked ? [...previous, i] : previous.filter((v) => v !== i)
                  )
                }
              />{" "}
              {day}
            </label>
          ))}
        </div>
      )}
      {draft.frequency === "monthly" && (
        <label>
          Day
          <select
            className="block w-full rounded border bg-background p-2"
            value={draft.monthDay}
            onChange={(e) => draft.setMonthDay(e.target.value)}
          >
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1}>{i + 1}</option>
            ))}
            <option value="last">Last day of month</option>
          </select>
        </label>
      )}
    </>
  );
}

function ScheduleDraftForm({
  props,
  draft,
  list,
  panel,
}: {
  props: Props;
  draft: Draft;
  list: ScheduleList;
  panel: ReportPanelWork;
}) {
  if (!props.published && !draft.editing) return null;
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="font-medium">{draft.editing ? "Edit disabled schedule" : "Create disabled schedule"}</p>
      <label className="block">
        Schedule name
        <Input maxLength={200} value={draft.name} onChange={(e) => draft.setName(e.target.value)} />
      </label>
      <label className="block">
        Time zone
        <Input value={draft.zone} maxLength={100} onChange={(e) => draft.setZone(e.target.value)} />
      </label>
      <RecurrenceFields draft={draft} />
      <Button
        type="button"
        disabled={!draft.name.trim() || !draft.time || !draft.zone.trim()}
        onClick={() => void panel.work(() => saveDraft(props, draft, list, panel))}
      >
        Save disabled schedule
      </Button>
      {draft.editing && (
        <Button type="button" variant="ghost" onClick={draft.reset}>
          Cancel edit
        </Button>
      )}
    </div>
  );
}

export function ReportSchedulePanel(props: Props) {
  const panel = useReportPanelWork(props.disabled, "Schedule request failed. Refresh before retrying.");
  const list = useScheduleList(props, panel);
  const draft = useScheduleDraft();
  return (
    <section aria-label="Report schedules" className="space-y-3 rounded border p-3">
      <h3 className="font-medium">Report schedules</h3>
      <p className="text-sm text-muted-foreground">
        Schedules use their pinned published version. New schedules start disabled. Recipients must be approved and
        delivery must be enabled by the server.
      </p>
      <fieldset disabled={props.disabled || panel.busy} className="space-y-3">
        <Button type="button" variant="outline" onClick={() => void panel.work(() => list.refresh())}>
          Refresh schedules
        </Button>
        {list.next && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const next = list.next;
              if (next) void panel.work(() => list.refresh(next));
            }}
          >
            Next schedules
          </Button>
        )}
        {list.rows.map((row) => (
          <ScheduleRow key={row.id} row={row} props={props} draft={draft} list={list} panel={panel} />
        ))}
        <ScheduleDraftForm props={props} draft={draft} list={list} panel={panel} />
      </fieldset>
      {panel.busy && <p role="status">Working…</p>}
      {panel.notice && <p role="status">{panel.notice}</p>}
      {panel.error && (
        <p role="alert" className="text-destructive">
          {panel.error}
        </p>
      )}
    </section>
  );
}
