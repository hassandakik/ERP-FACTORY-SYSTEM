import type { ClientErrorLike } from "@/lib/clientError";
/**
 * GuaranteeForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import type { CashAccount, Contract, Payment } from "../types";
import { useApiBase } from "../shared";
import { GuaranteeSummary } from "./GuaranteeSummary";
import { GuaranteePostToStatement } from "./GuaranteePostToStatement";
import { GuaranteeMoveToCash } from "./GuaranteeMoveToCash";
import { GuaranteeApplyAsRent } from "./GuaranteeApplyAsRent";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";

export // ──────────────────────────────────────────────────────────
// TAB 3: GUARANTEE TO STATEMENT
// ──────────────────────────────────────────────────────────
function GuaranteeForm({
  contract,
  cashAccounts,
  testIdPrefix,
  unitId,
  payments,
}: {
  contract: Contract;
  cashAccounts: CashAccount[];
  testIdPrefix: string;
  unitId: number;
  payments: Payment[];
}) {
  const apiBase = useApiBase();
  const { toast } = useToast();
  const tenantPays = apiBase.includes("/erp/") || apiBase.includes("/factory/");

  // Computed balances
  const totalGuarantee = parseFloat(contract.guaranteeAmount || "0");
  const usedAmount = parseFloat(contract.guaranteePostedAmount || "0");
  // remainingGuarantee: used by "Post to Statement" / "Move to Cash" sections only
  const remainingGuarantee = Math.max(0, totalGuarantee - usedAmount);
  const monthlyRent = parseFloat(contract.rentalAmount || "0");

  // Detect if any guarantee-applied payments exist (shows the undo section)
  const guaranteeAppliedPayments = payments.filter((p) => (p.notes ?? "").includes("[Guarantee applied]"));
  const hasGuaranteeApplied = guaranteeAppliedPayments.length > 0;
  const guaranteeAppliedTotal = guaranteeAppliedPayments.reduce((s, p) => s + parseFloat(String(p.amount || "0")), 0);

  // remainingForRent: independent of "Post to Statement" — tracks how much of the
  // guarantee has actually been applied as rent via payment records.
  const remainingForRent = Math.max(0, totalGuarantee - guaranteeAppliedTotal);

  // ── Post to Statement state ──
  const [postAmount, setPostAmount] = useState(contract.guaranteeAmount);
  const [postAccountId, setPostAccountId] = useState<string>("");
  const [postDate, setPostDate] = useState(new Date().toISOString().slice(0, 10));
  const [postNotes, setPostNotes] = useState("");

  // ── Move to Cash state ──
  const [moveAmount, setMoveAmount] = useState(remainingGuarantee.toFixed(2));
  const [moveAccountId, setMoveAccountId] = useState<string>("");
  const propertiesBase = apiBase === API.properties.rental.path;
  const defaultCashboxId = propertiesBase ? cashAccounts.find((a) => a.code === "PROP-RENT-CASH")?.id : undefined;
  useEffect(() => {
    if (!defaultCashboxId) return;
    setPostAccountId((old) => old || String(defaultCashboxId));
    setMoveAccountId((old) => old || String(defaultCashboxId));
  }, [defaultCashboxId]);
  const [moveDate, setMoveDate] = useState(new Date().toISOString().slice(0, 10));
  const [moveNotes, setMoveNotes] = useState("");

  // ── Apply as Rent state ── default to 1 month's rent (or remaining if less)
  const defaultRentChunk = Math.min(monthlyRent, remainingForRent).toFixed(2);
  const [rentAmount, setRentAmount] = useState(defaultRentChunk);
  const [rentDate, setRentDate] = useState(new Date().toISOString().slice(0, 10));
  const [rentNotes, setRentNotes] = useState("");
  const [undoConfirm, setUndoConfirm] = useState(false);

  const rentAmountNum = parseFloat(rentAmount || "0");

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
    void queryClient.invalidateQueries({ queryKey: [apiBase + "/units", unitId, "detail"] });
    void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });
    if (propertiesBase) void queryClient.invalidateQueries({ queryKey: [API.accounts.ledger.path] });
  };

  const resetGuarantee = useResetGuarantee(apiBase, contract, toast, invalidate);

  const post = useMutation({
    mutationFn: () =>
      apiRequest("POST", `${apiBase}/contracts/${contract.id}/guarantee-to-statement`, {
        amount: postAmount,
        cashAccountId: postAccountId ? parseInt(postAccountId) : null,
        paymentDate: postDate,
        notes: postNotes,
      }),
    onSuccess: () => {
      toast({ title: "Guarantee posted to statement" });
      invalidate();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const moveToCash = useMutation({
    mutationFn: () =>
      apiRequest("POST", `${apiBase}/contracts/${contract.id}/guarantee-to-cash`, {
        amount: moveAmount,
        cashAccountId: parseInt(moveAccountId),
        paymentDate: moveDate,
        notes: moveNotes,
      }),
    onSuccess: () => {
      toast({ title: "Guarantee moved to cash successfully" });
      invalidate();
    },
    onError: (e: ClientErrorLike) =>
      toast({ title: "Transfer failed", description: e.message, variant: "destructive" }),
  });

  const applyToRent = useMutation({
    mutationFn: () =>
      apiRequest("POST", `${apiBase}/contracts/${contract.id}/guarantee-to-rent`, {
        amount: rentAmount,
        paymentDate: rentDate,
        notes: rentNotes,
      }),
    onSuccess: () => {
      toast({ title: "Guarantee applied to rent", description: "Rent ledger updated. No cash moved." });
      invalidate();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Apply failed", description: e.message, variant: "destructive" }),
  });

  const undoGuaranteeAsRent = useMutation({
    mutationFn: () => apiRequest("POST", `${apiBase}/contracts/${contract.id}/undo-guarantee-as-rent`, {}),
    onSuccess: async (res) => {
      const data = (await res.json()) as { reversed?: number };
      setUndoConfirm(false);
      toast({
        title: "Guarantee reversed",
        description: `${data.reversed} payment(s) removed. Rent months restored to unpaid.`,
      });
      invalidate();
    },
    onError: (e: ClientErrorLike) => {
      setUndoConfirm(false);
      toast({ title: "Undo failed", description: e.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4 pt-3">
      {/* Info bar */}
      <GuaranteeSummary
        contract={contract}
        resetGuarantee={resetGuarantee}
        testIdPrefix={testIdPrefix}
        usedAmount={usedAmount}
        totalGuarantee={totalGuarantee}
        hasGuaranteeApplied={hasGuaranteeApplied}
        remainingGuarantee={remainingGuarantee}
      />

      {/* ── Section 1: Post to Statement ── */}
      <GuaranteePostToStatement
        tenantPays={tenantPays}
        postAmount={postAmount}
        setPostAmount={setPostAmount}
        testIdPrefix={testIdPrefix}
        postDate={postDate}
        setPostDate={setPostDate}
        cashAccounts={cashAccounts}
        postAccountId={postAccountId}
        setPostAccountId={setPostAccountId}
        postNotes={postNotes}
        setPostNotes={setPostNotes}
        post={post}
      />

      {/* ── Section 2: Move to Cash ── */}
      <GuaranteeMoveToCash
        tenantPays={tenantPays}
        moveAmount={moveAmount}
        setMoveAmount={setMoveAmount}
        testIdPrefix={testIdPrefix}
        moveDate={moveDate}
        setMoveDate={setMoveDate}
        cashAccounts={cashAccounts}
        moveAccountId={moveAccountId}
        setMoveAccountId={setMoveAccountId}
        moveNotes={moveNotes}
        setMoveNotes={setMoveNotes}
        moveToCash={moveToCash}
      />

      {/* ── Section 3: Apply as Rent ── */}
      <GuaranteeApplyAsRent
        remainingForRent={remainingForRent}
        contract={contract}
        tenantPays={tenantPays}
        setRentAmount={setRentAmount}
        testIdPrefix={testIdPrefix}
        rentAmount={rentAmount}
        rentAmountNum={rentAmountNum}
        rentDate={rentDate}
        setRentDate={setRentDate}
        rentNotes={rentNotes}
        setRentNotes={setRentNotes}
        applyToRent={applyToRent}
      />

      {/* ── Section 4: Undo Guarantee Applied as Rent (only if it was done) ── */}
      {hasGuaranteeApplied && (
        <div className="border border-destructive/40 rounded-md p-3 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-destructive">Undo: Guarantee Applied as Rent</p>
            <Badge variant="destructive" className="text-xs">
              {guaranteeAppliedPayments.length} payment{guaranteeAppliedPayments.length !== 1 ? "s" : ""} — $
              {formatNumber(guaranteeAppliedTotal, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            The guarantee was applied toward rent on {guaranteeAppliedPayments.length} month
            {guaranteeAppliedPayments.length !== 1 ? "s" : ""}. Clicking below will reverse all those payments, restore
            those months to unpaid, and reverse the accounting voucher entries. The guarantee deposit itself remains
            intact.
          </p>
          {!undoConfirm ? (
            <div className="flex justify-end">
              <Button
                variant="destructive"
                onClick={() => setUndoConfirm(true)}
                data-testid={`button-${testIdPrefix}-undo-guarantee-rent`}
              >
                Undo Guarantee as Rent
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 flex-wrap bg-destructive/10 rounded-md p-2">
              <p className="text-xs font-medium text-destructive">
                This will reverse {guaranteeAppliedPayments.length} payment(s) totalling $
                {formatNumber(guaranteeAppliedTotal, { minimumFractionDigits: 2, maximumFractionDigits: 3 })}. Are you
                sure?
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setUndoConfirm(false)}
                  disabled={undoGuaranteeAsRent.isPending}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => undoGuaranteeAsRent.mutate()}
                  disabled={undoGuaranteeAsRent.isPending}
                  data-testid={`button-${testIdPrefix}-undo-guarantee-rent-confirm`}
                >
                  {undoGuaranteeAsRent.isPending ? "Reversing…" : "Yes, Reverse"}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function useResetGuarantee(
  apiBase: string,
  contract: Contract,
  toast: ReturnType<typeof useToast>["toast"],
  invalidate: () => void
) {
  return useMutation({
    mutationFn: () => apiRequest("DELETE", `${apiBase}/contracts/${contract.id}/guarantee-to-statement`, {}),
    onSuccess: () => {
      toast({ title: "Guarantee status reset" });
      invalidate();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Reset failed", description: e.message, variant: "destructive" }),
  });
}
// ──────────────────────────────────────────────────────────
// TAB 4: END CONTRACT
// ──────────────────────────────────────────────────────────
