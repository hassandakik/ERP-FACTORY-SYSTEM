// Extracted from ./ProductionTargetWeeklyBonusPaymentsPanel.tsx to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import { useEffect, useMemo, useState } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import { mondayOfProductionBonusWeek } from "@shared/productionTargetBonusWeeklyMethod";
import { localDateStr } from "../factoryProductionTargetsModel";
import { ProductionTargetWeeklyBonusPaymentsTable, type WeeklyRow } from "./ProductionTargetWeeklyBonusPaymentsTable";
export { usd } from "./ProductionTargetWeeklyBonusPaymentsTable";

type WeeklyHistory = { start: string; end: string; currency: "USD"; payments: WeeklyRow[] };

type Account = { id: number; name: string; code: string; accountType: string; openingCurrency: string | null };

type Accounts = { accounts: Account[] };

type PostResult = { posted: number; replayed: number };

type WeeklyReconciliation = {
  paymentCount: number;
  passed: number;
  failed: number;
  discrepancies: Array<{ paymentId: number; workerId: number; weekStart: string; issues: string[] }>;
  note: string;
};

const base = "/api/factory/production-target-bonuses/weekly-payments";

async function api<T>(method: "GET" | "POST", url: string, body?: unknown): Promise<T> {
  const response = await factoryApiRequest(method, url, body);
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.message || "Weekly bonus payment request failed");
  return result as T;
}

export function useProductionTargetWeeklyBonusPaymentsPanelState({ initialDate }: { initialDate: string }) {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const monday = mondayOfProductionBonusWeek(initialDate) ?? initialDate;
  const [start, setStart] = useState(monday);
  const [end, setEnd] = useState(monday);
  const [selected, setSelected] = useState<number[]>([]);
  const [accountId, setAccountId] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => localDateStr(new Date()));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reverseRow, setReverseRow] = useState<WeeklyRow | null>(null);
  const [reversalDate, setReversalDate] = useState(() => localDateStr(new Date()));
  const [reason, setReason] = useState("");
  const [exporting, setExporting] = useState(false);
  const [audit, setAudit] = useState<WeeklyReconciliation | null>(null);
  useEffect(() => {
    const day = mondayOfProductionBonusWeek(initialDate) ?? initialDate;
    setStart(day);
    setEnd(day);
    setSelected([]);
    setAudit(null);
  }, [initialDate]);
  const valid = Boolean(
    mondayOfProductionBonusWeek(start) === start &&
    mondayOfProductionBonusWeek(end) === end &&
    start <= end &&
    (Date.parse(end) - Date.parse(start)) / 86400000 <= 366
  );
  const { data, error, isLoading } = useQuery<WeeklyHistory>({
    queryKey: [base, start, end],
    enabled: valid,
    queryFn: () => api("GET", base + "?" + new URLSearchParams({ start, end }).toString()),
  });
  const { data: accountData, error: accountError } = useQuery<Accounts>({
    queryKey: ["/api/factory/staff-tracking/production-bonuses/payment-accounts"],
    queryFn: () => api("GET", "/api/factory/staff-tracking/production-bonuses/payment-accounts"),
  });
  const cashAccounts = (accountData?.accounts ?? []).filter(
    (a) => !a.openingCurrency || a.openingCurrency.toUpperCase() === "USD"
  );
  const rows = useMemo(() => data?.payments ?? [], [data]);
  const payable = rows.filter(
    (r) => r.decisionStatus === "approved" && !r.paymentStatus && Number(r.approvedAmount) > 0
  );
  const chosen = useMemo(
    () =>
      rows.filter(
        (r) =>
          selected.includes(Number(r.reviewId)) &&
          r.decisionStatus === "approved" &&
          !r.paymentStatus &&
          Number(r.approvedAmount) > 0
      ),
    [rows, selected]
  );
  const allSelected = payable.length > 0 && payable.every((r) => selected.includes(Number(r.reviewId)));
  const total = chosen.reduce((sum, r) => sum + Number(r.approvedAmount), 0);
  const canPay = chosen.length > 0 && Boolean(accountId) && Boolean(paymentDate) && !isLoading;
  const reconcile = useMutation({
    mutationFn: () =>
      api<WeeklyReconciliation>(
        "GET",
        "/api/factory/production-target-bonuses/weekly-reconciliation?" + new URLSearchParams({ start, end }).toString()
      ),
    onSuccess: (data) => setAudit(data),
    onError: (error: Error) =>
      toast({
        title: "Could not reconcile weekly bonuses",
        description: error.message,
        variant: "destructive",
      }),
  });
  const payment = useMutation({
    mutationFn: () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return api<PostResult>("POST", base + "/post", {
        confirm: true,
        currency: "USD",
        paymentDate,
        cashAccountId: Number(accountId),
        selections: chosen.map((r) => ({
          weekStart: r.weekStart,
          workerId: Number(r.workerId),
          expectedAmount: String(r.approvedAmount),
        })),
      });
    },
    onSuccess: (result) => {
      toast({
        title: "Weekly flat bonus payments posted",
        description: result.posted + " new vouchers; " + result.replayed + " exact retries. Check Daybook.",
      });
      setSelected([]);
      setConfirmOpen(false);
      void queryClient.invalidateQueries({ queryKey: [base] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/weekly-reviews"] });
    },
    onError: (error: Error) => {
      setConfirmOpen(false);
      toast({ title: "No weekly bonus payment posted", description: error.message, variant: "destructive" });
    },
  });
  const reversal = useMutation({
    mutationFn: () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return api("POST", base + "/" + defined(reverseRow, "weekly bonus payment to reverse").paymentId + "/reverse", {
        confirm: true,
        reversalDate,
        reason: reason.trim(),
      });
    },
    onSuccess: () => {
      toast({
        title: "Weekly bonus payment reversed",
        description: "A reversing Receipt voucher was created; the worker/week cannot be paid twice.",
      });
      setReverseRow(null);
      setReason("");
      void queryClient.invalidateQueries({ queryKey: [base] });
    },
    onError: (error: Error) =>
      toast({ title: "Reversal not posted", description: error.message, variant: "destructive" }),
  });
  return {
    accountError,
    accountId,
    allSelected,
    audit,
    canPay,
    cashAccounts,
    chosen,
    confirmOpen,
    data,
    end,
    error,
    exporting,
    isLoading,
    payable,
    payment,
    paymentDate,
    reason,
    reconcile,
    recordChanges,
    reversal,
    reversalDate,
    reverseRow,
    rows,
    selected,
    setAccountId,
    setAudit,
    setConfirmOpen,
    setEnd,
    setExporting,
    setPaymentDate,
    setReason,
    setReversalDate,
    setReverseRow,
    setSelected,
    setStart,
    start,
    toast,
    total,
    valid,
  };
}

export function ProductionTargetWeeklyBonusPaymentsPanelSection({
  isLoading,
  recordChanges,
  rows,
  selected,
  setConfirmOpen,
  setReason,
  setReversalDate,
  setReverseRow,
  setSelected,
}: Pick<
  ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>,
  | "isLoading"
  | "recordChanges"
  | "rows"
  | "selected"
  | "setConfirmOpen"
  | "setReason"
  | "setReversalDate"
  | "setReverseRow"
  | "setSelected"
>) {
  return (
    <ProductionTargetWeeklyBonusPaymentsTable
      isLoading={isLoading}
      rows={rows}
      selected={selected}
      setSelected={setSelected}
      recordChanges={recordChanges}
      setConfirmOpen={setConfirmOpen}
      setReverseRow={setReverseRow}
      setReversalDate={setReversalDate}
      setReason={setReason}
    />
  );
}
