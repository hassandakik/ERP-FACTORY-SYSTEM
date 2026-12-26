import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createRecipientSchema,
  setRecipientEnabledSchema,
  retryDeliverySchema,
} from "@shared/reportBuilder/deliveryCommands";
import { useReportPanelWork, type ReportPanelWork } from "./useReportPanelWork";
import {
  submitSelection,
  useDeliveryData,
  type DeliveryData,
  type DeliveryPanelProps,
  type RecipientSummary,
  type ReportDeliveryUiAdapter,
} from "./useReportDeliveryData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderText, reportBuilderCatalog } from "@/i18n/catalog/report-builder";

export type { ReportDeliveryUiAdapter } from "./useReportDeliveryData";

type Props = DeliveryPanelProps;

function RecipientRow({
  row,
  props,
  data,
  panel,
}: {
  row: RecipientSummary;
  props: Props;
  data: DeliveryData;
  panel: ReportPanelWork;
}) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { target, adapter } = props;
  const allowlist = target.kind === "allowlist";
  const selectionLocked = target.kind === "schedule" && target.enabled;
  function toggle(checked: boolean) {
    data.setSelected((previous) =>
      checked ? [...previous, row.id].slice(0, 50) : previous.filter((id) => id !== row.id)
    );
  }
  function approve() {
    void panel.work(async () => {
      await adapter.setRecipientEnabled(
        setRecipientEnabledSchema.parse({
          recipientId: row.id,
          expectedUpdatedAt: row.updatedAt,
          enabled: !row.enabled,
        })
      );
      await data.list();
    });
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {!allowlist && (
        <input
          type="checkbox"
          aria-label={reportBuilderText("report-builder.selectName", { name: row.name })}
          disabled={!data.loaded || !row.enabled || selectionLocked}
          checked={data.selected.includes(row.id)}
          onChange={(e) => toggle(e.target.checked)}
        />
      )}
      <span className="flex-1">
        {row.name} · {row.kind} · {row.chatId} ·{" "}
        {row.enabled ? t("report-builder.approved") : t("report-builder.disabled")}
      </span>
      {allowlist && (
        <Button type="button" size="sm" variant="outline" onClick={approve}>
          {row.enabled ? t("report-builder.disable") : t("report-builder.approve")}
        </Button>
      )}
    </div>
  );
}

function CreateRecipientForm({
  adapter,
  data,
  panel,
}: {
  adapter: ReportDeliveryUiAdapter;
  data: DeliveryData;
  panel: ReportPanelWork;
}) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [name, setName] = useState("");
  const [chat, setChat] = useState("");
  const [kind, setKind] = useState<"individual" | "group">("individual");
  function create() {
    void panel.work(async () => {
      await adapter.createRecipient(createRecipientSchema.parse({ name, kind, chatId: chat.trim() }));
      if (panel.alive.current) {
        setName("");
        setChat("");
        panel.setNotice(t("report-builder.recipientCreatedDisabled"));
      }
      await data.list();
    });
  }
  return (
    <div className="space-y-2 border-t pt-2">
      <Input
        aria-label={t("report-builder.recipientName")}
        value={name}
        maxLength={200}
        onChange={(e) => setName(e.target.value)}
      />
      <select
        aria-label={t("report-builder.recipientType")}
        className="w-full rounded border bg-background p-2"
        value={kind}
        onChange={(e) => setKind(e.target.value === "group" ? "group" : "individual")}
      >
        <option value="individual">{t("report-builder.individual")}</option>
        <option value="group">{t("report-builder.group")}</option>
      </select>
      <Input
        aria-label={t("report-builder.exactWhatsappChatId")}
        placeholder={kind === "group" ? t("report-builder.groupIdGUs") : "Number@c.us"}
        value={chat}
        onChange={(e) => setChat(e.target.value)}
      />
      <Button type="button" disabled={!name.trim() || !chat.trim()} onClick={create}>
        {t("report-builder.addDisabledRecipient")}
      </Button>
    </div>
  );
}

function SelectedRecipients({ props, data, panel }: { props: Props; data: DeliveryData; panel: ReportPanelWork }) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  const { target } = props;
  const locked = target.kind === "schedule" && target.enabled;
  const manual = target.kind === "manual";
  return (
    <>
      <p className="text-sm">{tNode("report-builder.selectedAcrossPages", { count: data.selected.length })}</p>
      {data.selected.map((id) => (
        <div className="flex items-center justify-between text-xs" key={id}>
          <span>{data.rows.find((r) => r.id === id)?.name ?? id}</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={locked}
            onClick={() => data.setSelected((previous) => previous.filter((v) => v !== id))}
          >
            {t("report-builder.remove")}
          </Button>
        </div>
      ))}
      <Button
        type="button"
        disabled={!data.loaded || (manual && !data.selected.length) || locked}
        onClick={() => void submitSelection(props, data, panel)}
      >
        {manual ? t("report-builder.queueSelected") : t("report-builder.saveRecipientList")}
      </Button>
    </>
  );
}

function DeliveryStatus({ props, data, panel }: { props: Props; data: DeliveryData; panel: ReportPanelWork }) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  const { target, adapter } = props;
  if (target.kind !== "manual") return null;
  return (
    <>
      {data.deliveries.map((d) => (
        <div className="space-y-1 rounded border p-2 text-sm" key={d.id}>
          <p>
            {data.rows.find((r) => r.id === d.recipientId)?.name ?? d.recipientId} · {d.state}
          </p>
          {d.providerMessageId && (
            <p className="break-all text-xs">
              {tNode("report-builder.providerId", { providerMessageId: d.providerMessageId })}
            </p>
          )}
          {d.state === "uncertain" && <p>{t("report-builder.verifyOutcome")}</p>}
          {d.state === "failed" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void panel.work(async () => {
                  await adapter.retry(retryDeliverySchema.parse({ runId: target.runId, deliveryId: d.id }));
                  await data.refreshDeliveries();
                })
              }
            >
              {t("report-builder.requestRetry")}
            </Button>
          )}
        </div>
      ))}
    </>
  );
}

const titles = {
  get allowlist() {
    return reportBuilderText("report-builder.approvedWhatsappRecipients");
  },
  get schedule() {
    return reportBuilderText("report-builder.scheduleRecipients");
  },
  get manual() {
    return reportBuilderText("report-builder.whatsappReportDelivery");
  },
} as const;

export function ReportDeliveryPanel(props: Props) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  const panel = useReportPanelWork(props.disabled, t("report-builder.requestFailedRefreshPermission"));
  const data = useDeliveryData(props, panel);
  const { target, adapter } = props;
  return (
    <div className="space-y-3 rounded border p-3">
      <h3 className="font-medium">{titles[target.kind]}</h3>
      <p className="text-xs text-muted-foreground">{t("report-builder.onlyApproved")}</p>
      <fieldset disabled={props.disabled || panel.busy} className="space-y-2">
        <Button type="button" variant="outline" onClick={() => void panel.work(data.refresh)}>
          {tNode("report-builder.refreshRecipients", {
            value: target.kind === "manual" ? ` ${t("report-builder.deliveryStatus")}` : "",
          })}
        </Button>
        {data.next && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const next = data.next;
              if (next) void panel.work(() => data.list(next));
            }}
          >
            {t("report-builder.nextRecipients")}
          </Button>
        )}
        {data.rows.map((row) => (
          <RecipientRow key={row.id} row={row} props={props} data={data} panel={panel} />
        ))}
        {target.kind === "allowlist" ? (
          <CreateRecipientForm adapter={adapter} data={data} panel={panel} />
        ) : (
          <SelectedRecipients props={props} data={data} panel={panel} />
        )}
        <DeliveryStatus props={props} data={data} panel={panel} />
      </fieldset>
      {panel.busy && <p role="status">{t("report-builder.working")}</p>}
      {panel.notice && <p role="status">{panel.notice}</p>}
      {panel.error && (
        <ErrorText role="alert" className="text-destructive">
          {panel.error}
        </ErrorText>
      )}
    </div>
  );
}
