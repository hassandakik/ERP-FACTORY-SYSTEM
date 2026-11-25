import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createRecipientSchema,
  setRecipientEnabledSchema,
  setScheduleRecipientsSchema,
  queueManualDeliverySchema,
  retryDeliverySchema,
  type DeliveryState,
} from "@shared/reportBuilder/deliveryCommands";
import type { z } from "zod";
import { useReportPanelWork, type ReportPanelWork } from "./useReportPanelWork";

export interface RecipientSummary {
  id: string;
  name: string;
  kind: string;
  chatId: string;
  enabled: boolean;
  updatedAt: string;
}
export interface DeliverySummary {
  id: string;
  recipientId: string;
  state: DeliveryState;
  providerMessageId: string | null;
  updatedAt: string;
}
export interface ReportDeliveryUiAdapter {
  listRecipients(input: { after?: string; limit: number }): Promise<{ items: RecipientSummary[]; next: string | null }>;
  createRecipient(input: z.output<typeof createRecipientSchema>): Promise<RecipientSummary>;
  setRecipientEnabled(input: z.output<typeof setRecipientEnabledSchema>): Promise<RecipientSummary>;
  listScheduleRecipients(input: { templateId: string; scheduleId: string }): Promise<string[]>;
  setScheduleRecipients(input: z.output<typeof setScheduleRecipientsSchema>): Promise<unknown>;
  queueManual(input: z.output<typeof queueManualDeliverySchema>): Promise<unknown>;
  listDeliveries(input: { runId: string }): Promise<DeliverySummary[]>;
  retry(input: z.output<typeof retryDeliverySchema>): Promise<unknown>;
}
type Target =
  | { kind: "manual"; runId: string }
  | { kind: "schedule"; templateId: string; scheduleId: string; updatedAt: string; enabled: boolean }
  | { kind: "allowlist" };

type Props = {
  adapter: ReportDeliveryUiAdapter;
  target: Target;
  disabled: boolean;
  onScheduleChanged?: () => void;
};

function useDeliveryData({ adapter, target }: Props, panel: ReportPanelWork) {
  const [rows, setRows] = useState<RecipientSummary[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(target.kind !== "schedule");
  const [deliveries, setDeliveries] = useState<DeliverySummary[]>([]);
  async function list(after?: string) {
    const result = await adapter.listRecipients({ after, limit: 50 });
    if (result.items.length > 50) throw Error("Recipient limit");
    if (panel.alive.current) {
      setRows(result.items);
      setNext(result.next);
    }
  }
  async function refreshDeliveries() {
    if (target.kind !== "manual") return;
    const items = await adapter.listDeliveries({ runId: target.runId });
    if (items.length > 50) throw Error("Delivery limit");
    if (panel.alive.current) setDeliveries(items);
  }
  async function refresh() {
    await list();
    if (target.kind === "manual") await refreshDeliveries();
    if (target.kind !== "schedule") return;
    const ids = await adapter.listScheduleRecipients({ templateId: target.templateId, scheduleId: target.scheduleId });
    if (ids.length > 50 || new Set(ids).size !== ids.length) throw Error("Recipient list invalid");
    if (panel.alive.current) {
      setSelected(ids);
      setLoaded(true);
    }
  }
  return { rows, next, selected, setSelected, loaded, setLoaded, deliveries, list, refresh, refreshDeliveries };
}

type DeliveryData = ReturnType<typeof useDeliveryData>;

function submitSelection(props: Props, data: DeliveryData, panel: ReportPanelWork) {
  const { target, adapter, onScheduleChanged } = props;
  return panel.work(async () => {
    if (target.kind === "manual") {
      await adapter.queueManual(queueManualDeliverySchema.parse({ runId: target.runId, recipientIds: data.selected }));
      if (panel.alive.current) {
        data.setSelected([]);
        panel.setNotice("Delivery request queued, not yet accepted.");
      }
      await data.refreshDeliveries();
    } else if (target.kind === "schedule" && !target.enabled && data.loaded) {
      await adapter.setScheduleRecipients(
        setScheduleRecipientsSchema.parse({
          templateId: target.templateId,
          scheduleId: target.scheduleId,
          expectedUpdatedAt: target.updatedAt,
          recipientIds: data.selected,
        })
      );
      if (panel.alive.current) {
        data.setLoaded(false);
        panel.setNotice("Schedule recipients saved.");
        onScheduleChanged?.();
      }
    }
  });
}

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
          aria-label={"Select " + row.name}
          disabled={!data.loaded || !row.enabled || selectionLocked}
          checked={data.selected.includes(row.id)}
          onChange={(e) => toggle(e.target.checked)}
        />
      )}
      <span className="flex-1">
        {row.name} · {row.kind} · {row.chatId} · {row.enabled ? "Approved" : "Disabled"}
      </span>
      {allowlist && (
        <Button type="button" size="sm" variant="outline" onClick={approve}>
          {row.enabled ? "Disable" : "Approve"}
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
  const [name, setName] = useState("");
  const [chat, setChat] = useState("");
  const [kind, setKind] = useState<"individual" | "group">("individual");
  function create() {
    void panel.work(async () => {
      await adapter.createRecipient(createRecipientSchema.parse({ name, kind, chatId: chat.trim() }));
      if (panel.alive.current) {
        setName("");
        setChat("");
        panel.setNotice("Recipient created disabled.");
      }
      await data.list();
    });
  }
  return (
    <div className="space-y-2 border-t pt-2">
      <Input aria-label="Recipient name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
      <select
        aria-label="Recipient type"
        className="w-full rounded border bg-background p-2"
        value={kind}
        onChange={(e) => setKind(e.target.value === "group" ? "group" : "individual")}
      >
        <option value="individual">Individual</option>
        <option value="group">Group</option>
      </select>
      <Input
        aria-label="Exact WhatsApp chat ID"
        placeholder={kind === "group" ? "Group ID@g.us" : "Number@c.us"}
        value={chat}
        onChange={(e) => setChat(e.target.value)}
      />
      <Button type="button" disabled={!name.trim() || !chat.trim()} onClick={create}>
        Add disabled recipient
      </Button>
    </div>
  );
}

function SelectedRecipients({ props, data, panel }: { props: Props; data: DeliveryData; panel: ReportPanelWork }) {
  const { target } = props;
  const locked = target.kind === "schedule" && target.enabled;
  const manual = target.kind === "manual";
  return (
    <>
      <p className="text-sm">{data.selected.length} selected across pages.</p>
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
            Remove
          </Button>
        </div>
      ))}
      <Button
        type="button"
        disabled={!data.loaded || (manual && !data.selected.length) || locked}
        onClick={() => void submitSelection(props, data, panel)}
      >
        {manual ? "Queue selected deliveries" : "Save recipient list"}
      </Button>
    </>
  );
}

function DeliveryStatus({ props, data, panel }: { props: Props; data: DeliveryData; panel: ReportPanelWork }) {
  const { target, adapter } = props;
  if (target.kind !== "manual") return null;
  return (
    <>
      {data.deliveries.map((d) => (
        <div className="space-y-1 rounded border p-2 text-sm" key={d.id}>
          <p>
            {data.rows.find((r) => r.id === d.recipientId)?.name ?? d.recipientId} · {d.state}
          </p>
          {d.providerMessageId && <p className="break-all text-xs">Provider ID: {d.providerMessageId}</p>}
          {d.state === "uncertain" && <p>Verify the outcome in WhatsApp. Automatic retry is blocked.</p>}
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
              Request retry
            </Button>
          )}
        </div>
      ))}
    </>
  );
}

const titles = {
  allowlist: "Approved WhatsApp recipients",
  schedule: "Schedule recipients",
  manual: "WhatsApp report delivery",
} as const;

export function ReportDeliveryPanel(props: Props) {
  const panel = useReportPanelWork(
    props.disabled,
    "Request failed. Refresh permissions and current records before retrying."
  );
  const data = useDeliveryData(props, panel);
  const { target, adapter } = props;
  return (
    <div className="space-y-3 rounded border p-3">
      <h3 className="font-medium">{titles[target.kind]}</h3>
      <p className="text-xs text-muted-foreground">
        Only approved recipients can receive the exact validated workbook. Provider acceptance is not confirmation of
        delivery.
      </p>
      <fieldset disabled={props.disabled || panel.busy} className="space-y-2">
        <Button type="button" variant="outline" onClick={() => void panel.work(data.refresh)}>
          Refresh recipients{target.kind === "manual" ? " and delivery status" : ""}
        </Button>
        {data.next && (
          <Button type="button" variant="outline" onClick={() => void panel.work(() => data.list(data.next!))}>
            Next recipients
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
      {panel.busy && <p role="status">Working…</p>}
      {panel.notice && <p role="status">{panel.notice}</p>}
      {panel.error && (
        <p role="alert" className="text-destructive">
          {panel.error}
        </p>
      )}
    </div>
  );
}
