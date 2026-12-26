import { ErrorText } from "@/components/error-help/ErrorText";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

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
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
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
        {row.name} · {row.enabled ? t("report-builder.enabled") : t("report-builder.disabled")}
      </p>
      <p>
        {row.recurrence.frequency} · {row.recurrence.time} · {row.timezone}
      </p>
      <p className="break-all text-xs">{tNode("report-builder.version", { versionId: row.versionId })}</p>
      {row.nextRunAt && <p>{tNode("report-builder.nextOccurrenceUtc", { nextRunAt: row.nextRunAt })}</p>}
      <Button type="button" size="sm" variant="outline" disabled={row.enabled} onClick={() => draft.edit(row)}>
        {t("report-builder.edit")}
      </Button>{" "}
      <Button type="button" size="sm" variant="outline" onClick={toggle}>
        {row.enabled ? t("report-builder.pause") : t("report-builder.enable")}
      </Button>
      {deliveryAdapter && (
        <details>
          <summary>{t("report-builder.configureWhatsapp")}</summary>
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
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <>
      <label className="block">
        {t("report-builder.frequency")}
        <select
          className="block w-full rounded border bg-background p-2"
          value={draft.frequency}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "daily" || v === "weekly" || v === "monthly") draft.setFrequency(v);
          }}
        >
          <option value="daily">{t("report-builder.daily")}</option>
          <option value="weekly">{t("report-builder.weekly")}</option>
          <option value="monthly">{t("report-builder.monthly")}</option>
        </select>
      </label>
      <label className="block">
        {t("report-builder.localTime")}
        <Input type="time" value={draft.time} onChange={(e) => draft.setTime(e.target.value)} />
      </label>
      {draft.frequency === "weekly" && (
        <div className="flex flex-wrap gap-2">
          {[
            t("report-builder.sun"),
            t("report-builder.mon"),
            t("report-builder.tue"),
            t("report-builder.wed"),
            t("report-builder.thu"),
            t("report-builder.fri"),
            t("report-builder.sat"),
          ].map((day, i) => (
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
          {t("report-builder.day")}
          <select
            className="block w-full rounded border bg-background p-2"
            value={draft.monthDay}
            onChange={(e) => draft.setMonthDay(e.target.value)}
          >
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1}>{i + 1}</option>
            ))}
            <option value="last">{t("report-builder.lastDayMonth")}</option>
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
  const { t } = useModuleTranslation(reportBuilderCatalog);
  if (!props.published && !draft.editing) return null;
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="font-medium">
        {draft.editing ? t("report-builder.editDisabledSchedule") : t("report-builder.createDisabled")}
      </p>
      <label className="block">
        {t("report-builder.scheduleName")}
        <Input maxLength={200} value={draft.name} onChange={(e) => draft.setName(e.target.value)} />
      </label>
      <label className="block">
        {t("report-builder.timeZone")}
        <Input value={draft.zone} maxLength={100} onChange={(e) => draft.setZone(e.target.value)} />
      </label>
      <RecurrenceFields draft={draft} />
      <Button
        type="button"
        disabled={!draft.name.trim() || !draft.time || !draft.zone.trim()}
        onClick={() => void panel.work(() => saveDraft(props, draft, list, panel))}
      >
        {t("report-builder.saveDisabledSchedule")}
      </Button>
      {draft.editing && (
        <Button type="button" variant="ghost" onClick={draft.reset}>
          {t("report-builder.cancelEdit")}
        </Button>
      )}
    </div>
  );
}

export function ReportSchedulePanel(props: Props) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const panel = useReportPanelWork(props.disabled, t("report-builder.scheduleRequestFailedRefresh"));
  const list = useScheduleList(props, panel);
  const draft = useScheduleDraft();
  return (
    <section aria-label={t("report-builder.reportSchedules")} className="space-y-3 rounded border p-3">
      <h3 className="font-medium">{t("report-builder.reportSchedules")}</h3>
      <p className="text-sm text-muted-foreground">{t("report-builder.schedulesUseTheir")}</p>
      <fieldset disabled={props.disabled || panel.busy} className="space-y-3">
        <Button type="button" variant="outline" onClick={() => void panel.work(() => list.refresh())}>
          {t("report-builder.refreshSchedules")}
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
            {t("report-builder.nextSchedules")}
          </Button>
        )}
        {list.rows.map((row) => (
          <ScheduleRow key={row.id} row={row} props={props} draft={draft} list={list} panel={panel} />
        ))}
        <ScheduleDraftForm props={props} draft={draft} list={list} panel={panel} />
      </fieldset>
      {panel.busy && <p role="status">{t("report-builder.working")}</p>}
      {panel.notice && <p role="status">{panel.notice}</p>}
      {panel.error && (
        <ErrorText role="alert" className="text-destructive">
          {panel.error}
        </ErrorText>
      )}
    </section>
  );
}
