// Extracted from ./usePostOffloadDialogState.ts
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useAdminOverride } from "@/hooks/use-admin-override";
import type { HistoryRow, MutationResult, PostOffloadCharge, PostOffloadDialogProps } from "./postoffloaddialog/types";
import { invalidateChargeQueries } from "./postoffloaddialog/utils";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { saveErrorToast } from "@/lib/saveErrorToast";
export function usePostOffloadChargeState(container: PostOffloadDialogProps["container"]) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { toast } = useToast();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();

  // New-charge form state
  const [newCharges, setNewCharges] = useState<PostOffloadCharge[]>([]);
  const [txDate, setTxDate] = useState<string>(() => toIsoLocalDate(new Date()));
  const [createResult, setCreateResult] = useState<MutationResult | null>(null);

  // Edit mode state
  const [editingCharge, setEditingCharge] = useState<HistoryRow | null>(null);
  const [editDesc, setEditDesc] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editCcy, setEditCcy] = useState("USD");
  const [editLedgerId, setEditLedgerId] = useState("");
  const [editTxDate, setEditTxDate] = useState<string>(() => toIsoLocalDate(new Date()));
  const [editResult, setEditResult] = useState<MutationResult | null>(null);
  const [editLegacyRate, setEditLegacyRate] = useState("");

  // Undo state
  const [undoCharge, setUndoCharge] = useState<HistoryRow | null>(null);
  const [undoResult, setUndoResult] = useState<MutationResult | null>(null);
  const [undoDate, setUndoDate] = useState<string>(() => toIsoLocalDate(new Date()));

  // History visibility
  const [historyExpanded, setHistoryExpanded] = useState(true);

  // ── Charge history query ─────────────────────────────────────────────────
  const { data: chargeHistory = [] } = useQuery<HistoryRow[]>({
    queryKey: [`/api/factory/containers/${container?.id}/post-offload-charges`],
    enabled: !!container?.id,
    select: (rows: HistoryRow[]) => rows,
  });

  const activeCharges = chargeHistory.filter((r) => !r.deletedAt);
  const undoneCharges = chargeHistory.filter((r) => !!r.deletedAt);

  // ── Create mutation ──────────────────────────────────────────────────────
  const postOffloadMutation = useMutation({
    mutationFn: async ({
      containerId,
      charges: c,
      txDate: d,
    }: {
      containerId: number;
      charges: {
        description: string;
        amount: string;
        currencyCode: string;
        ledgerAccountId: number | null;
        supplierId: number | null;
      }[];
      txDate: string;
    }) => {
      const res = await factoryApiRequest("POST", `/api/factory/containers/${containerId}/post-offload-charges`, {
        charges: c,
        txDate: d,
      });
      return res.json();
    },
    onSuccess: (data) => {
      if (container) invalidateChargeQueries(container.id);
      setCreateResult(data);
      setNewCharges([]);
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.saveFailed") }),
  });

  // ── Edit mutation ────────────────────────────────────────────────────────
  const editMutation = useMutation({
    mutationFn: editRequest,
    onSuccess: (data) => {
      if (container) invalidateChargeQueries(container.id);
      setEditResult(data);
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.updateFailed") }),
  });

  // ── Legacy rebuild mutation ──────────────────────────────────────────────
  const rebuildMutation = useMutation({
    mutationFn: async ({
      containerId,
      chargeId,
      legacyBaselineRate,
      expectedVersion,
    }: {
      containerId: number;
      chargeId: number;
      legacyBaselineRate: number;
      expectedVersion: number;
    }) => {
      const res = await factoryApiRequest(
        "PATCH",
        `/api/factory/containers/${containerId}/post-offload-charges/${chargeId}/legacy-rebuild`,
        { legacyBaselineRate, expectedVersion }
      );
      return res.json();
    },
    onSuccess: (data) => {
      if (container) invalidateChargeQueries(container.id);
      setEditResult(data);
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.updateFailed") }),
  });

  // ── Undo mutation ────────────────────────────────────────────────────────
  const undoMutation = useMutation({
    mutationFn: async ({ containerId, chargeId, body }: { containerId: number; chargeId: number; body: unknown }) => {
      const res = await factoryApiRequest(
        "DELETE",
        `/api/factory/containers/${containerId}/post-offload-charges/${chargeId}`,
        body
      );
      return res.json();
    },
    onSuccess: (data) => {
      if (container) invalidateChargeQueries(container.id);
      if (data.alreadyUndone) {
        toast({
          title: t("factory-containers.alreadyUndone"),
          description: t("factory-containers.thisChargeWasAlready"),
        });
        setUndoCharge(null);
      } else {
        setUndoResult(data);
        setUndoCharge(null);
      }
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.undoFailed") }),
  });
  return {
    toast,
    wrapAdminAction,
    AdminDialog,
    newCharges,
    setNewCharges,
    txDate,
    setTxDate,
    createResult,
    setCreateResult,
    editingCharge,
    setEditingCharge,
    editDesc,
    setEditDesc,
    editAmount,
    setEditAmount,
    editCcy,
    setEditCcy,
    editLedgerId,
    setEditLedgerId,
    editTxDate,
    setEditTxDate,
    editResult,
    setEditResult,
    editLegacyRate,
    setEditLegacyRate,
    undoCharge,
    setUndoCharge,
    undoResult,
    setUndoResult,
    undoDate,
    setUndoDate,
    historyExpanded,
    setHistoryExpanded,
    chargeHistory,
    activeCharges,
    undoneCharges,
    postOffloadMutation,
    editMutation,
    rebuildMutation,
    undoMutation,
  };
}

async function editRequest({ containerId, chargeId, body }: { containerId: number; chargeId: number; body: unknown }) {
  const res = await factoryApiRequest(
    "PATCH",
    `/api/factory/containers/${containerId}/post-offload-charges/${chargeId}`,
    body
  );
  return res.json();
}
