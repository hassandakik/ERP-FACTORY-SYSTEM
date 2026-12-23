// Extracted from ./FactoryTransporters.tsx to keep that module under the source-size cap.
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { toIsoLocalDate } from "@/lib/format/dates";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useQuery } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatUsd } from "@/lib/moneyDisplay";
import { API, AccountSelect, type LedgerAccount } from "./AccountSelect";
export { API, type Transporter, type TransporterDetail } from "./AccountSelect";

export function fmtUsd(n: number | null | undefined) {
  const value = n == null || isNaN(n) ? 0 : n;
  return formatUsd(value, 2);
}

// ─────────────────────────────────────────────────────────────
// CHARGE DIALOG
// ─────────────────────────────────────────────────────────────
export function ChargeDialog({
  transporterId,
  open,
  onClose,
}: {
  transporterId: number;
  open: boolean;
  onClose: () => void;
}) {
  const { selectedCompany } = useCompany();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { toast } = useToast();
  const [amount, setAmount] = useState("");
  const [txDate, setTxDate] = useState(() => toIsoLocalDate(new Date()));
  const [description, setDescription] = useState("");
  const [expenseAccountId, setExpenseAccountId] = useState("");

  const { data: accounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: companyQueryKey("/api/factory/transporter-accounts", selectedCompany?.id),
    enabled: open && Boolean(selectedCompany?.id),
  });

  const charge = useRecordChangeMutation({
    mutationFn: () =>
      apiRequest("POST", `${API}/${transporterId}/charges`, {
        amount,
        txDate,
        description,
        expenseAccountId: parseInt(expenseAccountId),
      }),
    onSuccess: () => {
      toast({ title: "Charge recorded" });
      void queryClient.invalidateQueries({ queryKey: [API] });
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(API, selectedCompany?.id, transporterId) });
      setAmount("");
      setDescription("");
      onClose();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Charge</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Dr Expense Account / Cr Transporter Account</p>
            <div>
              <Label>Amount ($) *</Label>
              <NumericInput
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                aria-label="Amount ($)"
                data-testid="input-charge-amount"
              />
            </div>
            <div>
              <Label>Date *</Label>
              <Input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                aria-label="Date"
                data-testid="input-charge-date"
              />
            </div>
            <div>
              <Label>Expense Account *</Label>
              <AccountSelect
                accounts={accounts}
                value={expenseAccountId}
                onChange={setExpenseAccountId}
                placeholder="Select expense account…"
                filter={(a) => ["Expense", "Direct Expense", "Indirect Expense"].includes(a.accountType)}
              />
            </div>
            <DescriptionField description={description} setDescription={setDescription} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() => wrapAdminAction(() => charge.mutate(), "Record Charge")}
              disabled={!amount || !expenseAccountId || charge.isPending}
              data-testid="button-save-charge"
            >
              {charge.isPending ? "Saving…" : "Record Charge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// PAYMENT DIALOG
// ─────────────────────────────────────────────────────────────
export function PaymentDialog({
  transporterId,
  open,
  onClose,
}: {
  transporterId: number;
  open: boolean;
  onClose: () => void;
}) {
  const { selectedCompany } = useCompany();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { toast } = useToast();
  const [amount, setAmount] = useState("");
  const [txDate, setTxDate] = useState(() => toIsoLocalDate(new Date()));
  const [description, setDescription] = useState("");
  const [cashAccountId, setCashAccountId] = useState("");

  const { data: accounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: companyQueryKey("/api/factory/transporter-accounts", selectedCompany?.id),
    enabled: open && Boolean(selectedCompany?.id),
  });

  const pay = useRecordChangeMutation({
    mutationFn: () =>
      apiRequest("POST", `${API}/${transporterId}/payments`, {
        amount,
        txDate,
        description,
        cashAccountId: parseInt(cashAccountId),
      }),
    onSuccess: () => {
      toast({ title: "Payment recorded" });
      void queryClient.invalidateQueries({ queryKey: [API] });
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(API, selectedCompany?.id, transporterId) });
      setAmount("");
      setDescription("");
      onClose();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Dr Transporter Account / Cr Cash</p>
            <div>
              <Label>Amount ($) *</Label>
              <NumericInput
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                aria-label="Amount ($)"
                data-testid="input-payment-amount"
              />
            </div>
            <div>
              <Label>Date *</Label>
              <Input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                aria-label="Date"
                data-testid="input-payment-date"
              />
            </div>
            <div>
              <Label>Cash / Bank Account *</Label>
              <AccountSelect
                accounts={accounts}
                value={cashAccountId}
                onChange={setCashAccountId}
                placeholder="Select cash account…"
                filter={(a) => ["Cash", "Bank"].includes(a.accountType)}
              />
            </div>
            <PaymentDescriptionField description={description} setDescription={setDescription} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() => wrapAdminAction(() => pay.mutate(), "Record Payment")}
              disabled={!amount || !cashAccountId || pay.isPending}
              data-testid="button-save-payment"
            >
              {pay.isPending ? "Saving…" : "Record Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

function DescriptionField({
  description,
  setDescription,
}: {
  description: string;
  setDescription: (value: string) => void;
}) {
  return (
    <div>
      <Label>Description</Label>
      <Textarea
        rows={2}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="e.g. Container offload BL#12345"
        aria-label="Description"
        data-testid="input-charge-desc"
      />
    </div>
  );
}

function PaymentDescriptionField({
  description,
  setDescription,
}: {
  description: string;
  setDescription: (value: string) => void;
}) {
  return (
    <div>
      <Label>Description</Label>
      <Textarea
        rows={2}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="e.g. Payment for April services"
        aria-label="Description"
        data-testid="input-payment-desc"
      />
    </div>
  );
}
