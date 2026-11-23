// Extracted from ./RetailShiftPanel.tsx
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { makeKey } from "./retailPosTypes";

export interface RetailShift {
  id: number;
  companyId: number;
  locationId: number;
  userId: string;
  username: string;
  cashAccountId: number | null;
  status: string;
  openingCash: string;
  closingCash?: string | null;
  expectedCash?: string | null;
  variance?: string | null;
  openedAt: string;
  closedAt?: string | null;
}

interface ShiftSummary {
  shift: RetailShift;
  salesCount: number;
  paymentMethods: Record<string, number>;
  cashSales: number;
  cashRefunds: number;
  cashIn: number;
  cashOut: number;
  expectedCash: number;
}

interface DrawerLedgerBalance {
  cashAccountId: number;
  accountName: string;
  accountCode: string | null;
  balance: string;
}

interface CashReason {
  reasonCode: string;
  label: string | null;
  direction: "cash_in" | "cash_out" | "either";
  source: "mapping" | "default" | "none";
}

interface CashReasonList {
  reasons: CashReason[];
}

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export function useRetailShiftPanelPart1(
  locationId: {
    locationId: number | null;
    cashAccountId?: number | null;
    onShiftChange: (shift: RetailShift | null) => void;
  }["locationId"],
  cashAccountId: {
    locationId: number | null;
    cashAccountId?: number | null;
    onShiftChange: (shift: RetailShift | null) => void;
  }["cashAccountId"],
  onShiftChange: {
    locationId: number | null;
    cashAccountId?: number | null;
    onShiftChange: (shift: RetailShift | null) => void;
  }["onShiftChange"]
) {
  const { toast } = useToast();
  const [closingCash, setClosingCash] = useState(0);
  const [movementAmount, setMovementAmount] = useState(0);
  const [movementReason, setMovementReason] = useState("");
  const [movementReasonCode, setMovementReasonCode] = useState("");

  const currentQuery = useQuery<RetailShift | null>({
    queryKey: ["retail-current-shift", locationId],
    queryFn: async () =>
      json<RetailShift | null>(
        await fetch(`/api/pos/shifts/current?locationId=${locationId}`, { credentials: "include" })
      ),
    enabled: Boolean(locationId),
    staleTime: 10_000,
  });

  // Wave 17 (D): each movement is journalled against the account its reason code maps to.
  const reasonsQuery = useQuery<CashReasonList>({
    queryKey: ["retail-cash-reasons"],
    queryFn: async () =>
      json<CashReasonList>(await fetch("/api/retail/financial/cash-reasons", { credentials: "include" })),
    enabled: Boolean(locationId),
    staleTime: 60_000,
  });

  const shift = currentQuery.data ?? null;
  // When a shift is open its drawer account is fixed; otherwise the selected
  // POS Cash account (or configured location default) determines the balance.
  const drawerAccountId = shift ? shift.cashAccountId : (cashAccountId ?? null);
  const ledgerBalanceQuery = useQuery<DrawerLedgerBalance>({
    queryKey: ["retail-shift-ledger-balance", locationId, drawerAccountId],
    queryFn: async () =>
      json<DrawerLedgerBalance>(
        await fetch(
          `/api/pos/retail/shift-ledger-balance?locationId=${locationId}${drawerAccountId ? `&cashAccountId=${drawerAccountId}` : ""}`,
          { credentials: "include" }
        )
      ),
    enabled: Boolean(locationId),
    staleTime: 5_000,
  });
  useEffect(() => onShiftChange(shift), [shift, onShiftChange]);

  const historyQuery = useQuery<RetailShift[]>({
    queryKey: ["retail-shift-history", locationId],
    queryFn: async () =>
      json<RetailShift[]>(
        await fetch(`/api/pos/shifts/history?locationId=${locationId}&limit=5`, { credentials: "include" })
      ),
    enabled: Boolean(locationId),
    staleTime: 15_000,
  });

  const summaryQuery = useQuery<ShiftSummary>({
    queryKey: ["retail-shift-summary", shift?.id],
    queryFn: async () =>
      json<ShiftSummary>(await fetch(`/api/pos/retail/shifts/${shift!.id}/summary`, { credentials: "include" })),
    enabled: Boolean(shift?.id),
    staleTime: 5_000,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["retail-current-shift"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-shift-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-shift-history"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-shift-ledger-balance"] }),
    ]);
  };

  const openMutation = useMutation({
    mutationFn: async () => {
      if (!locationId) throw new Error("Select a selling location first");
      const response = await apiRequest("POST", "/api/pos/shifts/open", {
        locationId,
        cashAccountId: drawerAccountId,
      });
      return response.json();
    },
    onSuccess: async () => {
      await refresh();
      toast({ title: "Cashier shift opened" });
    },
    onError: (error: Error) =>
      toast({ title: "Could not open shift", description: error.message, variant: "destructive" }),
  });

  const movementMutation = useMutation({
    mutationFn: async (movementType: "cash_in" | "cash_out") => {
      if (!shift) throw new Error("Open a shift first");
      if (movementAmount <= 0 || !movementReason.trim()) throw new Error("Enter an amount and reason");
      if (!movementReasonCode) throw new Error("Choose a cash movement reason");
      const chosen = (reasonsQuery.data?.reasons ?? []).find((reason) => reason.reasonCode === movementReasonCode);
      if (chosen && chosen.direction !== "either" && chosen.direction !== movementType) {
        throw new Error("This reason cannot be used for this cash movement direction.");
      }
      const response = await apiRequest("POST", `/api/pos/retail/shifts/${shift.id}/cash-movements`, {
        movementType,
        amount: movementAmount,
        reason: movementReason.trim(),
        reasonCode: movementReasonCode,
        idempotencyKey: makeKey(`retail-${movementType}`),
      });
      return response.json();
    },
    onSuccess: async () => {
      setMovementAmount(0);
      setMovementReason("");
      setMovementReasonCode("");
      await refresh();
      toast({ title: "Cash drawer movement recorded" });
    },
    onError: (error: Error) =>
      toast({ title: "Cash movement failed", description: error.message, variant: "destructive" }),
  });

  const closeMutation = useMutation({
    mutationFn: async () => {
      if (!shift) throw new Error("No open shift");
      const response = await apiRequest("POST", `/api/pos/shifts/${shift.id}/close`, {
        closingCash,
        notes: "Retail POS shift close",
      });
      return response.json();
    },
    onSuccess: async () => {
      await refresh();
      toast({ title: "Cashier shift closed" });
    },
    onError: (error: Error) =>
      toast({ title: "Could not close shift", description: error.message, variant: "destructive" }),
  });
  return {
    closingCash,
    setClosingCash,
    movementAmount,
    setMovementAmount,
    movementReason,
    setMovementReason,
    movementReasonCode,
    setMovementReasonCode,
    reasonsQuery,
    shift,
    ledgerBalanceQuery,
    historyQuery,
    summaryQuery,
    openMutation,
    movementMutation,
    closeMutation,
  };
}
