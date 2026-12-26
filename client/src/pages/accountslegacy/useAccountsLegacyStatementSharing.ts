import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { errorToast } from "@/lib/errorToast";
// Extracted from ./useAccountsLegacyStatementModel.ts
import { searchAny } from "@shared/searchNormalization";
import { normalizeWhatsAppStatementAccountType } from "@shared/whatsappStatementAccountType";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useRef, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useReactToPrint } from "react-to-print";
import { getQueryFn, queryClient, apiRequest } from "@/lib/queryClient";
import { WaRule, WaChat } from "../accounts/accountTypes";
import type { StatementSendInput } from "../accounts/AccountStatementViewTypes";
import { useAccountsLegacyDialogsModel } from "./useAccountsLegacyDialogsModel";
import { DEFAULT_WA_RULE } from "./useAccountsLegacyModelConstants";
import { API } from "@/lib/api/endpoints";
import { useWhatsAppStatementReceipt } from "./useWhatsAppStatementReceipt";
import { accountsText as t, accountsText, accountsCatalog } from "@/i18n/catalog/accounts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useAccountsLegacyStatementSharing() {
  const { t: mt } = useModuleTranslation(accountsCatalog);
  const d = useAccountsLegacyDialogsModel();

  const [filterCurrency, setFilterCurrency] = useState<"all" | "CFA">("all");
  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });
  const [exportLang, setExportLang] = useState<"en" | "fr" | "ar">("en");

  // ─── WhatsApp rule state ─────────────────────────────────────────────────
  const [dialogRequested, setWaRuleDialogOpen] = useState(false);
  const [waRuleDraft, setWaRuleDraft] = useState<WaRule>(DEFAULT_WA_RULE);
  const [waChatSearch, setWaChatSearch] = useState("");

  const selectedAccountType = d.selectedAccount ? normalizeWhatsAppStatementAccountType(d.selectedAccount.type) : null;
  const selectedAccountId = d.selectedAccount?.accountId ?? null;
  const selectedAccountIsLedger = !!selectedAccountId && !!selectedAccountType;
  const waTargetKey = `${d.selectedCompany?.id}:${selectedAccountType}:${selectedAccountId}`;
  const [waDraftTarget, setWaDraftTarget] = useState<string | null>(null);

  const waRuleDialogOpen = dialogRequested && selectedAccountIsLedger && waDraftTarget === waTargetKey;
  const waChatKey = ["/api/whatsapp/chats/pos?includeContacts=true", d.selectedCompany?.id];
  const {
    data: waChatsRaw = [],
    isFetching: waChatsLoading,
    isError: waChatsError,
    refetch: refetchWaChats,
  } = useQuery<WaChat[]>({
    queryKey: waChatKey,
    staleTime: 60_000,
    enabled: waRuleDialogOpen,
  });

  const waRuleBase = d.appMode === "factory" ? "/api/factory/accounts" : "/api/accounts";
  const waRuleKey = [waRuleBase, d.selectedCompany?.id, selectedAccountType, selectedAccountId, "whatsapp-rule"];
  const { data: waRule = null, isSuccess: waRuleLoaded } = useQuery<WaRule | null>({
    queryKey: waRuleKey,
    queryFn: (context) =>
      getQueryFn<WaRule | null>({ on401: "throw" })({
        ...context,
        queryKey: [`${waRuleBase}/${selectedAccountId}/whatsapp-rule?accountType=${selectedAccountType}`],
      }),
    enabled: selectedAccountIsLedger && !!d.selectedCompany?.id,
    staleTime: 30_000,
  });

  const filteredWaChats = useMemo(() => {
    if (!waChatSearch.trim()) return waChatsRaw;
    return waChatsRaw.filter((c) => searchAny(waChatSearch, c.name, c.contactName, c.id));
  }, [waChatsRaw, waChatSearch]);

  const openWaRuleDialog = () => {
    if (!selectedAccountType || !waRuleLoaded) {
      d.toast(errorToast(t("accounts.unableOpenWhatsapp"), t("accounts.waitAccountRuleLoad")));
      return;
    }
    // Reopening must fetch again even if an empty directory was cached.
    void queryClient.invalidateQueries({ queryKey: waChatKey, exact: true, refetchType: "none" });
    setWaDraftTarget(waTargetKey);
    setWaRuleDraft(waRule ?? DEFAULT_WA_RULE);
    setWaChatSearch("");
    setWaRuleDialogOpen(true);
  };

  const saveWaRuleMutation = useMutation({
    mutationFn: async (rule: WaRule) => {
      if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");
      if (!selectedAccountType || waDraftTarget !== waTargetKey)
        throw new Error(accountsText("accounts.accountChangedReopenWhatsapp"));
      const { enabled, whatsappChatId, sendOnPayment, sendOnReceipt, sendOnJournal } = rule;
      const res = await apiRequest("PUT", `${waRuleBase}/${selectedAccountId}/whatsapp-rule`, {
        accountType: selectedAccountType,
        enabled,
        whatsappChatId,
        sendOnPayment,
        sendOnReceipt,
        sendOnJournal,
      });
      await throwIfResNotOk(res);
      return res.json();
    },
    onSuccess: () => {
      d.toast({ title: t("accounts.whatsappRuleSaved") });
      setWaRuleDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: waRuleKey });
    },
    onError: (err: ClientErrorLike) => {
      d.toast(errorToast(t("accounts.saveFailed"), err?.message ?? t("accounts.unknownError")));
    },
  });

  const setStatementReceipt = useWhatsAppStatementReceipt(waTargetKey, d.toast);

  const sendWaStatementMutation = useMutation({
    mutationFn: async ({ accountId, startDate, endDate }: StatementSendInput) => {
      if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");
      const url =
        d.appMode === "factory"
          ? `/api/factory/accounts/${accountId}/send-statement-whatsapp`
          : `/api/accounts/${accountId}/send-statement-whatsapp`;
      if (!selectedAccountType || accountId !== selectedAccountId)
        throw new Error(accountsText("accounts.accountChangedReopenThe"));
      const res = await apiRequest("POST", url, { accountType: selectedAccountType, startDate, endDate });
      if (!res.ok) throw new Error((await res.json()).message || "Send failed");
      const result = await res.json();
      if (result.success !== true || result.deliveryStatus !== "accepted")
        throw new Error(accountsText("accounts.whatsappDidNotConfirm"));
      return { result, url, target: waTargetKey, accountType: selectedAccountType };
    },
    onSuccess: ({ result, url, target, accountType }) => {
      d.toast({ title: t("accounts.statementQueued"), description: t("accounts.deliveryBeingChecked") });
      if (typeof result.messageId === "string" && typeof result.senderInstanceId === "string") {
        setStatementReceipt({
          target,
          url,
          accountType,
          messageId: result.messageId,
          senderInstanceId: result.senderInstanceId,
        });
      }
    },
    onError: saveErrorToast(d.toast, { title: t("accounts.whatsappSendFailed") }),
  });

  const printRef = useRef<HTMLDivElement>(null);
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: d.selectedAccount ? `Statement - ${d.selectedAccount.name}` : mt("accounts.accountStatement2"),
  });
  return {
    d,
    filterCurrency,
    setFilterCurrency,
    currentUser,
    exportLang,
    setExportLang,
    waRuleDialogOpen,
    setWaRuleDialogOpen,
    waRuleDraft,
    setWaRuleDraft,
    waChatSearch,
    setWaChatSearch,
    selectedAccountIsLedger,
    waChatsLoading,
    waChatsError,
    refetchWaChats,
    waRule,
    filteredWaChats,
    openWaRuleDialog,
    saveWaRuleMutation,
    sendWaStatementMutation,
    printRef,
    handlePrint,
  };
}
