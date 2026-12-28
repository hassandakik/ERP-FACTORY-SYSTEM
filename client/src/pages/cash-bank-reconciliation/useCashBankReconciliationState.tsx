import { confirmAction } from "@/components/ConfirmHost";
// Extracted from ./CashBankReconciliation.tsx to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  exact,
  json,
  upload,
  type Account,
  type Detail,
  type Preview,
  type Statement,
} from "./CashBankReconciliationTypes";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  cashBankReconciliationCatalog,
  cashBankReconciliationText,
  type CashBankReconciliationMessageKey,
} from "@/i18n/catalog/cash-bank-reconciliation";
import { doneToast } from "@/lib/errorToast";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useCashBankReconciliationState() {
  const { t } = useModuleTranslation(cashBankReconciliationCatalog);
  const [location] = useLocation();
  const factory = location.startsWith("/factory/");
  const properties = location.startsWith("/properties/");
  const createPath = factory ? "/factory/create" : properties ? "/properties/create" : "/vouchers";
  const voucherPath = (voucherId: number) =>
    factory
      ? `/factory/voucher-detail/${voucherId}`
      : properties
        ? `/properties/voucher-detail/${voucherId}`
        : `/voucher-detail/${voucherId}`;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const accounts = useQuery<Account[]>({
    queryKey: ["/api/accounting/cash-bank/accounts"],
    queryFn: () => json("/api/accounting/cash-bank/accounts"),
    retry: false,
  });
  const [account, setAccount] = useState("");
  const current = useMemo(
    () => accounts.data?.find((a) => `${a.accountKind}:${a.accountId}` === account),
    [account, accounts.data]
  );
  const [statementId, setStatementId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    currency: "USD",
    periodStart: "",
    periodEnd: "",
    openingBalance: "",
    closingBalance: "",
  });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [reviewCategory, setReviewCategory] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const listUrl = current
    ? `/api/accounting/cash-bank/statements?accountKind=${current.accountKind}&accountId=${current.accountId}`
    : null;
  const statements = useQuery<Statement[]>({
    queryKey: ["cash-bank-statements", listUrl],
    queryFn: () => json(defined(listUrl, "statement list URL")),
    enabled: !!listUrl,
    retry: false,
  });
  const detail = useQuery<Detail>({
    queryKey: ["cash-bank-detail", statementId],
    queryFn: () => json(`/api/accounting/cash-bank/statements/${statementId}`),
    enabled: !!statementId,
    retry: false,
  });
  const previewMutation = useMutation({
    mutationFn: () =>
      upload("/api/accounting/cash-bank/preview", statementFormData(current, file, form)) as Promise<Preview>,
    onSuccess: (out) => setPreview(out),
    onError: saveErrorToast(toast, { title: t("cash-bank-reconciliation.statementPreviewFailed") }),
  });
  const importMutation = useMutation({
    mutationFn: () =>
      upload("/api/accounting/cash-bank/import", statementFormData(current, file, form)) as Promise<{
        statementId: number;
      }>,
    onSuccess: async (out) => {
      toast({ title: t("cash-bank-reconciliation.statementImportedNoLedger") });
      setStatementId(out.statementId);
      setPreview(null);
      setFile(null);
      await queryClient.invalidateQueries({ queryKey: ["cash-bank-statements"] });
      await queryClient.invalidateQueries({ queryKey: ["cash-bank-detail"] });
    },
    onError: saveErrorToast(toast, { title: t("cash-bank-reconciliation.importRefused") }),
  });
  const announce = (title: CashBankReconciliationMessageKey, description: CashBankReconciliationMessageKey) =>
    toast(doneToast(t(title), t(description)));
  const matchMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLine || !selectedEntry) throw new Error(t("cash-bank-reconciliation.selectOneStatementLine"));
      const response = await apiRequest("POST", "/api/accounting/cash-bank/matches", {
        statementLineId: selectedLine,
        voucherEntryId: selectedEntry,
        reason: reason || null,
      });
      return response.json();
    },
    onSuccess: async () => {
      announce(
        "cash-bank-reconciliation.bankMovementMatched",
        "cash-bank-reconciliation.existingAccountingVouchersWere"
      );
      setSelectedLine(null);
      setSelectedEntry(null);
      setReason("");
      await queryClient.invalidateQueries({ queryKey: ["cash-bank-detail"] });
    },
    onError: saveErrorToast(toast, { title: t("cash-bank-reconciliation.matchRefused") }),
  });
  const reviewMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLine) throw new Error(t("cash-bank-reconciliation.selectAStatementMovement"));
      const result = await apiRequest("POST", `/api/accounting/cash-bank/lines/${selectedLine}/review`, {
        category: reviewCategory || null,
        note: reviewNote || null,
      });
      return result.json();
    },
    onSuccess: async () => {
      announce(
        "cash-bank-reconciliation.bankTransactionReviewed",
        "cash-bank-reconciliation.thisClassificationDoesNot"
      );
      await queryClient.invalidateQueries({ queryKey: ["cash-bank-detail"] });
    },
    onError: saveErrorToast(toast, { title: t("cash-bank-reconciliation.reviewNotSaved") }),
  });
  const unmatchMutation = useMutation({
    mutationFn: async (matchId: number) => sendUnmatch(matchId),
    onSuccess: async () => {
      announce("cash-bank-reconciliation.matchCancelled", "cash-bank-reconciliation.theStatementAndVoucher");
      await queryClient.invalidateQueries({ queryKey: ["cash-bank-detail"] });
    },
    onError: saveErrorToast(toast, { title: t("cash-bank-reconciliation.unmatchRefused") }),
  });

  const selected = detail.data?.lines.find((l) => l.id === selectedLine);
  const suggestions = (detail.data?.bookEntries ?? []).filter(
    (e) => e.eligible && selected && exact(e.amount, selected.amount) && e.currency === detail.data?.statement.currency
  );
  const chosen = detail.data?.bookEntries.find((e) => e.entryId === selectedEntry);
  const matchesValid =
    !!selected &&
    selected.status !== "matched" &&
    !!chosen &&
    chosen.eligible &&
    exact(selected.amount, chosen.amount) &&
    chosen.currency === detail.data?.statement.currency;
  const busy = previewMutation.isPending || importMutation.isPending;
  // Exact unmatched voucher candidates first, as the table lists them.
  const bookEntriesShown = [...(detail.data?.bookEntries ?? [])].sort((a, b) => {
    const ax = suggestions.some((x) => x.entryId === a.entryId) ? 0 : 1;
    const bx = suggestions.some((x) => x.entryId === b.entryId) ? 0 : 1;
    return ax - bx;
  });
  return {
    account,
    accounts,
    bookEntriesShown,
    busy,
    createPath,
    current,
    detail,
    file,
    form,
    importMutation,
    matchMutation,
    matchesValid,
    preview,
    previewMutation,
    reason,
    reviewCategory,
    reviewMutation,
    reviewNote,
    selected,
    selectedEntry,
    selectedLine,
    setAccount,
    setFile,
    setForm,
    setPreview,
    setReason,
    setReviewCategory,
    setReviewNote,
    setSelectedEntry,
    setSelectedLine,
    setStatementId,
    statementId,
    statements,
    suggestions,
    confirmUnmatch: (line: Detail["lines"][number]) => confirmUnmatch(line, unmatchMutation.mutate),
    unmatchMutation,
    voucherPath,
  };
}

async function sendUnmatch(matchId: number) {
  const response = await apiRequest("POST", `/api/accounting/cash-bank/matches/${matchId}/void`, {
    reason: `Unmatch bank reconciliation #${matchId}`,
  });
  return response.json();
}

export function CashBankReconciliationSection({
  reviewCategory,
  reviewMutation,
  reviewNote,
  selectedLine,
  setReviewCategory,
  setReviewNote,
}: Pick<
  ReturnType<typeof useCashBankReconciliationState>,
  "reviewCategory" | "reviewMutation" | "reviewNote" | "selectedLine" | "setReviewCategory" | "setReviewNote"
>) {
  const { t } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <div className="rounded-md border p-3 space-y-2">
      <Label>{t("cash-bank-reconciliation.classifySelectedTransactionNo")}</Label>
      <Select
        value={reviewCategory || "__none__"}
        onValueChange={(value) => setReviewCategory(value === "__none__" ? "" : value)}
        disabled={!selectedLine}
      >
        <SelectTrigger className="h-9 w-full text-sm" aria-label={t("cash-bank-reconciliation.reviewCategory")}>
          <SelectValue placeholder={t("cash-bank-reconciliation.notClassified")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">{t("cash-bank-reconciliation.notClassified")}</SelectItem>
          <SelectItem value="bank_fee">{t("cash-bank-reconciliation.bankFeeCharge")}</SelectItem>
          <SelectItem value="transfer">{t("cash-bank-reconciliation.bankCashTransfer")}</SelectItem>
          <SelectItem value="unidentified_receipt">{t("cash-bank-reconciliation.unidentifiedReceipt")}</SelectItem>
          <SelectItem value="unidentified_payment">{t("cash-bank-reconciliation.unidentifiedPayment")}</SelectItem>
          <SelectItem value="other">{t("cash-bank-reconciliation.otherInvestigation")}</SelectItem>
        </SelectContent>
      </Select>
      <Input
        placeholder={t("cash-bank-reconciliation.investigationNote")}
        disabled={!selectedLine}
        value={reviewNote}
        onChange={(e) => setReviewNote(e.target.value)}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={!selectedLine || reviewMutation.isPending}
        onClick={() => reviewMutation.mutate()}
      >
        {t("cash-bank-reconciliation.saveReview")}
      </Button>
    </div>
  );
}

function confirmUnmatch(line: Detail["lines"][number], unmatch: (id: number) => void) {
  const id = line.matchId;
  if (id === null) return;
  void confirmAction({
    title: cashBankReconciliationText("cash-bank-reconciliation.unmatchBankTransaction"),
    description: cashBankReconciliationText("cash-bank-reconciliation.thisRemovesTheMatch"),
    confirmText: cashBankReconciliationText("cash-bank-reconciliation.unmatch"),
    tone: "destructive",
    details: [
      { label: cashBankReconciliationText("cash-bank-reconciliation.match"), value: id },
      { label: cashBankReconciliationText("cash-bank-reconciliation.date"), value: String(line.date) },
      { label: cashBankReconciliationText("cash-bank-reconciliation.amount"), value: String(line.amount) },
    ],
  }).then((ok) => {
    if (ok) unmatch(id);
  });
}

function statementFormData(current: Account | undefined | null, file: File | null, form: Record<string, string>) {
  if (!current || !file) throw new Error(cashBankReconciliationText("cash-bank-reconciliation.selectAnAccountAnd"));
  const data = new FormData();
  data.set("file", file);
  data.set("accountKind", current.accountKind);
  data.set("accountId", String(current.accountId));
  for (const [k, v] of Object.entries(form)) data.set(k, v);
  return data;
}
