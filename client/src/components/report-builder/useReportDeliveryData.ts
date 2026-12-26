import { useState } from "react";
import {
  createRecipientSchema,
  setRecipientEnabledSchema,
  setScheduleRecipientsSchema,
  queueManualDeliverySchema,
  retryDeliverySchema,
  type DeliveryState,
} from "@shared/reportBuilder/deliveryCommands";
import type { z } from "zod";
import type { ReportPanelWork } from "./useReportPanelWork";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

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
export type DeliveryTarget =
  | { kind: "manual"; runId: string }
  | { kind: "schedule"; templateId: string; scheduleId: string; updatedAt: string; enabled: boolean }
  | { kind: "allowlist" };

export type DeliveryPanelProps = {
  adapter: ReportDeliveryUiAdapter;
  target: DeliveryTarget;
  disabled: boolean;
  onScheduleChanged?: () => void;
};

export function useDeliveryData({ adapter, target }: DeliveryPanelProps, panel: ReportPanelWork) {
  const [rows, setRows] = useState<RecipientSummary[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(target.kind !== "schedule");
  const [deliveries, setDeliveries] = useState<DeliverySummary[]>([]);
  async function list(after?: string) {
    const result = await adapter.listRecipients({ after, limit: 50 });
    if (result.items.length > 50) throw Error(reportBuilderText("report-builder.recipientLimit"));
    if (panel.alive.current) {
      setRows(result.items);
      setNext(result.next);
    }
  }
  async function refreshDeliveries() {
    if (target.kind !== "manual") return;
    const items = await adapter.listDeliveries({ runId: target.runId });
    if (items.length > 50) throw Error(reportBuilderText("report-builder.deliveryLimit"));
    if (panel.alive.current) setDeliveries(items);
  }
  async function refresh() {
    await list();
    if (target.kind === "manual") await refreshDeliveries();
    if (target.kind !== "schedule") return;
    const ids = await adapter.listScheduleRecipients({ templateId: target.templateId, scheduleId: target.scheduleId });
    if (ids.length > 50 || new Set(ids).size !== ids.length)
      throw Error(reportBuilderText("report-builder.recipientListInvalid"));
    if (panel.alive.current) {
      setSelected(ids);
      setLoaded(true);
    }
  }
  return { rows, next, selected, setSelected, loaded, setLoaded, deliveries, list, refresh, refreshDeliveries };
}

export type DeliveryData = ReturnType<typeof useDeliveryData>;

export function submitSelection(props: DeliveryPanelProps, data: DeliveryData, panel: ReportPanelWork) {
  const { target, adapter, onScheduleChanged } = props;
  return panel.work(async () => {
    if (target.kind === "manual") {
      await adapter.queueManual(queueManualDeliverySchema.parse({ runId: target.runId, recipientIds: data.selected }));
      if (panel.alive.current) {
        data.setSelected([]);
        panel.setNotice(reportBuilderText("report-builder.deliveryRequestQueuedNot"));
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
        panel.setNotice(reportBuilderText("report-builder.scheduleRecipientsSaved"));
        onScheduleChanged?.();
      }
    }
  });
}
