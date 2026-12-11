// Extracted from ./usePostOffloadDialogState.ts
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useAdminOverride } from "@/hooks/use-admin-override";
import type { HistoryRow, MutationResult, PostOffloadCharge, PostOffloadDialogProps } from "./postoffloaddialog/types";
import { invalidateChargeQueries } from "./postoffloaddialog/utils";

import { toIsoLocalDate } from "@/lib/format/dates";
export function usePostOffloadChargeState(container: PostOffloadDialogProps["container"]) {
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
  const [undoLegacyRate, setUndoLegacyRate] = useState("");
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
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to save charges");
      }
      return res.json();
    },
    onSuccess: (data) => {
      if (container) invalidateChargeQueries(container.id);
      setCreateResult(data);
      setNewCharges([]);
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  // ── Edit mutation ────────────────────────────────────────────────────────
  const editMutation = useMutation({
    mutationFn: async ({ containerId, chargeId, body }: { containerId: number; chargeId: number; body: unknown }) => {
      const res = await factoryApiRequest(
        "PATCH",
        `/api/factory/containers/${containerId}/post-offload-charges/${chargeId}`,
        body
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to update charge");
      }
      return res.json();
    },
    onSuccess: (data) => {
      if (container) invalidateChargeQueries(container.id);
      setEditResult(data);
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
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
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to rebuild charge");
      }
      return res.json();
    },
    onSuccess: (data) => {
      if (container) invalidateChargeQueries(container.id);
      setEditResult(data);
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
  });

  // ── Undo mutation ────────────────────────────────────────────────────────
  const undoMutation = useMutation({
    mutationFn: async ({ containerId, chargeId, body }: { containerId: number; chargeId: number; body: unknown }) => {
      const res = await factoryApiRequest(
        "DELETE",
        `/api/factory/containers/${containerId}/post-offload-charges/${chargeId}`,
        body
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to undo charge");
      }
      return res.json();
    },
    onSuccess: (data) => {
      if (container) invalidateChargeQueries(container.id);
      if (data.alreadyUndone) {
        toast({ title: "Already undone", description: "This charge was already reversed." });
        setUndoCharge(null);
      } else {
        setUndoResult(data);
        setUndoCharge(null);
      }
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Undo failed", description: err.message, variant: "destructive" });
    },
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
    undoLegacyRate,
    setUndoLegacyRate,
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
