import { useEffect, useRef, useState } from "react";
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
export function ReportDeliveryPanel({
  adapter,
  target,
  disabled,
  onScheduleChanged,
}: {
  adapter: ReportDeliveryUiAdapter;
  target: Target;
  disabled: boolean;
  onScheduleChanged?: () => void;
}) {
  const [rows, setRows] = useState<RecipientSummary[]>([]),
    [next, setNext] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]),
    [loaded, setLoaded] = useState(target.kind !== "schedule");
  const [deliveries, setDeliveries] = useState<DeliverySummary[]>([]);
  const [name, setName] = useState(""),
    [chat, setChat] = useState(""),
    [kind, setKind] = useState<"individual" | "group">("individual");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const locked = useRef(false),
    alive = useRef(true);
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
      if (alive.current) setError("Request failed. Refresh permissions and current records before retrying.");
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function list(after?: string) {
    const result = await adapter.listRecipients({ after, limit: 50 });
    if (result.items.length > 50) throw Error("Recipient limit");
    if (alive.current) {
      setRows(result.items);
      setNext(result.next);
    }
  }
  async function refreshDeliveries() {
    if (target.kind !== "manual") return;
    const items = await adapter.listDeliveries({ runId: target.runId });
    if (items.length > 50) throw Error("Delivery limit");
    if (alive.current) setDeliveries(items);
  }
  async function refresh() {
    await list();
    if (target.kind === "schedule") {
      const ids = await adapter.listScheduleRecipients({
        templateId: target.templateId,
        scheduleId: target.scheduleId,
      });
      if (ids.length > 50 || new Set(ids).size !== ids.length) throw Error("Recipient list invalid");
      if (alive.current) {
        setSelected(ids);
        setLoaded(true);
      }
    } else if (target.kind === "manual") await refreshDeliveries();
  }
  function submit() {
    void work(async () => {
      if (target.kind === "manual") {
        await adapter.queueManual(queueManualDeliverySchema.parse({ runId: target.runId, recipientIds: selected }));
        if (alive.current) {
          setSelected([]);
          setNotice("Delivery request queued, not yet accepted.");
        }
        await refreshDeliveries();
      } else if (target.kind === "schedule" && !target.enabled && loaded) {
        await adapter.setScheduleRecipients(
          setScheduleRecipientsSchema.parse({
            templateId: target.templateId,
            scheduleId: target.scheduleId,
            expectedUpdatedAt: target.updatedAt,
            recipientIds: selected,
          })
        );
        if (alive.current) {
          setLoaded(false);
          setNotice("Schedule recipients saved.");
          onScheduleChanged?.();
        }
      }
    });
  }
  return (
    <div className="space-y-3 rounded border p-3">
      <h3 className="font-medium">
        {target.kind === "allowlist"
          ? "Approved WhatsApp recipients"
          : target.kind === "schedule"
            ? "Schedule recipients"
            : "WhatsApp report delivery"}
      </h3>
      <p className="text-xs text-muted-foreground">
        Only approved recipients can receive the exact validated workbook. Provider acceptance is not confirmation of
        delivery.
      </p>
      <fieldset disabled={disabled || busy} className="space-y-2">
        <Button type="button" variant="outline" onClick={() => void work(refresh)}>
          Refresh recipients{target.kind === "manual" ? " and delivery status" : ""}
        </Button>
        {next && (
          <Button type="button" variant="outline" onClick={() => void work(() => list(next))}>
            Next recipients
          </Button>
        )}
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
            {target.kind !== "allowlist" && (
              <input
                type="checkbox"
                aria-label={"Select " + r.name}
                disabled={!loaded || !r.enabled || (target.kind === "schedule" && target.enabled)}
                checked={selected.includes(r.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? [...selected, r.id].slice(0, 50) : selected.filter((id) => id !== r.id)
                  )
                }
              />
            )}
            <span className="flex-1">
              {r.name} · {r.kind} · {r.chatId} · {r.enabled ? "Approved" : "Disabled"}
            </span>
            {target.kind === "allowlist" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  void work(async () => {
                    await adapter.setRecipientEnabled(
                      setRecipientEnabledSchema.parse({
                        recipientId: r.id,
                        expectedUpdatedAt: r.updatedAt,
                        enabled: !r.enabled,
                      })
                    );
                    await list();
                  })
                }
              >
                {r.enabled ? "Disable" : "Approve"}
              </Button>
            )}
          </div>
        ))}
        {target.kind === "allowlist" ? (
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
            <Button
              type="button"
              disabled={!name.trim() || !chat.trim()}
              onClick={() =>
                void work(async () => {
                  await adapter.createRecipient(createRecipientSchema.parse({ name, kind, chatId: chat.trim() }));
                  if (alive.current) {
                    setName("");
                    setChat("");
                    setNotice("Recipient created disabled.");
                  }
                  await list();
                })
              }
            >
              Add disabled recipient
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm">{selected.length} selected across pages.</p>
            {selected.map((id) => (
              <div className="flex items-center justify-between text-xs" key={id}>
                <span>{rows.find((r) => r.id === id)?.name ?? id}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={target.kind === "schedule" && target.enabled}
                  onClick={() => setSelected(selected.filter((v) => v !== id))}
                >
                  Remove
                </Button>
              </div>
            ))}
            <Button
              type="button"
              disabled={
                !loaded ||
                (target.kind === "manual" && !selected.length) ||
                (target.kind === "schedule" && target.enabled)
              }
              onClick={submit}
            >
              {target.kind === "manual" ? "Queue selected deliveries" : "Save recipient list"}
            </Button>
          </>
        )}
        {target.kind === "manual" &&
          deliveries.map((d) => (
            <div className="space-y-1 rounded border p-2 text-sm" key={d.id}>
              <p>
                {rows.find((r) => r.id === d.recipientId)?.name ?? d.recipientId} · {d.state}
              </p>
              {d.providerMessageId && <p className="break-all text-xs">Provider ID: {d.providerMessageId}</p>}
              {d.state === "uncertain" && <p>Verify the outcome in WhatsApp. Automatic retry is blocked.</p>}
              {d.state === "failed" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void work(async () => {
                      await adapter.retry(retryDeliverySchema.parse({ runId: target.runId, deliveryId: d.id }));
                      await refreshDeliveries();
                    })
                  }
                >
                  Request retry
                </Button>
              )}
            </div>
          ))}
      </fieldset>
      {busy && <p role="status">Working…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
