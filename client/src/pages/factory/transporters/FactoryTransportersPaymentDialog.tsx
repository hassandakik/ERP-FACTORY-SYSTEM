import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryTransporters.tsx to keep that module under the source-size cap.
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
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
import { API, AccountSelect, type LedgerAccount } from "./AccountSelect";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";
export { API, type Transporter, type TransporterDetail } from "./AccountSelect";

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
  const { t } = useModuleTranslation(factoryLoadingCatalog);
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
      toast({ title: t("factory-loading.chargeRecorded") });
      void queryClient.invalidateQueries({ queryKey: [API] });
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(API, selectedCompany?.id, transporterId) });
      setAmount("");
      setDescription("");
      onClose();
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.saveFailed") }),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("factory-loading.recordCharge")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">{t("factory-loading.drExpenseAccountCr")}</p>
            <div>
              <Label>{t("factory-loading.amount2")}</Label>
              <Amount3Section amount={amount} setAmount={setAmount} />
            </div>
            <div>
              <Label>{t("factory-loading.date2")}</Label>
              <Input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                aria-label={t("factory-loading.date")}
                data-testid="input-charge-date"
              />
            </div>
            <div>
              <Label>{t("factory-loading.expenseAccount")}</Label>
              <AccountSelect
                accounts={accounts}
                value={expenseAccountId}
                onChange={setExpenseAccountId}
                placeholder={t("factory-loading.selectExpenseAccount")}
                filter={(a) => ["Expense", "Direct Expense", "Indirect Expense"].includes(a.accountType)}
              />
            </div>
            <DescriptionField description={description} setDescription={setDescription} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {t("factory-loading.cancel")}
            </Button>
            <Button
              onClick={() => wrapAdminAction(() => charge.mutate(), t("factory-loading.recordCharge"))}
              disabled={!amount || !expenseAccountId || charge.isPending}
              data-testid="button-save-charge"
            >
              {charge.isPending ? t("factory-loading.saving") : t("factory-loading.recordCharge")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

function Amount3Section({ amount, setAmount }: { amount: string; setAmount: Dispatch<SetStateAction<string>> }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <NumericInput
      step="0.01"
      value={amount}
      onChange={(e) => setAmount(e.target.value)}
      aria-label={t("factory-loading.amount3")}
      data-testid="input-charge-amount"
    />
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
  const { t } = useModuleTranslation(factoryLoadingCatalog);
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
      toast({ title: t("factory-loading.paymentRecorded") });
      void queryClient.invalidateQueries({ queryKey: [API] });
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(API, selectedCompany?.id, transporterId) });
      setAmount("");
      setDescription("");
      onClose();
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.saveFailed") }),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("factory-loading.recordPayment")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">{t("factory-loading.drTransporterAccountCr")}</p>
            <div>
              <Label>{t("factory-loading.amount2")}</Label>
              <PaymentDialogSection amount={amount} setAmount={setAmount} />
            </div>
            <div>
              <Label>{t("factory-loading.date2")}</Label>
              <Input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                aria-label={t("factory-loading.date")}
                data-testid="input-payment-date"
              />
            </div>
            <div>
              <Label>{t("factory-loading.cashBankAccount")}</Label>
              <AccountSelect
                accounts={accounts}
                value={cashAccountId}
                onChange={setCashAccountId}
                placeholder={t("factory-loading.selectCashAccount")}
                filter={(a) => ["Cash", "Bank"].includes(a.accountType)}
              />
            </div>
            <PaymentDescriptionField description={description} setDescription={setDescription} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {t("factory-loading.cancel")}
            </Button>
            <Button
              onClick={() => wrapAdminAction(() => pay.mutate(), t("factory-loading.recordPayment"))}
              disabled={!amount || !cashAccountId || pay.isPending}
              data-testid="button-save-payment"
            >
              {pay.isPending ? t("factory-loading.saving") : t("factory-loading.recordPayment")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

function PaymentDialogSection({ amount, setAmount }: { amount: string; setAmount: Dispatch<SetStateAction<string>> }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <NumericInput
      step="0.01"
      value={amount}
      onChange={(e) => setAmount(e.target.value)}
      aria-label={t("factory-loading.amount3")}
      data-testid="input-payment-amount"
    />
  );
}

function DescriptionField({
  description,
  setDescription,
}: {
  description: string;
  setDescription: (value: string) => void;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div>
      <Label>{t("factory-loading.description")}</Label>
      <Textarea
        rows={2}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={t("factory-loading.eGContainerOffload")}
        aria-label={t("factory-loading.description")}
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
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div>
      <Label>{t("factory-loading.description")}</Label>
      <Textarea
        rows={2}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={t("factory-loading.eGPaymentFor")}
        aria-label={t("factory-loading.description")}
        data-testid="input-payment-desc"
      />
    </div>
  );
}
