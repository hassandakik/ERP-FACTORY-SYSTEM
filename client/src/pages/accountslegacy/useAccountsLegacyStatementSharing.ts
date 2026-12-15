// Extracted from ./useAccountsLegacyStatementModel.ts
import { searchAny } from "@shared/searchNormalization";
import { normalizeWhatsAppStatementAccountType } from "@shared/whatsappStatementAccountType";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useRef, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { type SubmitHandler } from "react-hook-form";
import { useReactToPrint } from "react-to-print";
import { getQueryFn, queryClient, apiRequest } from "@/lib/queryClient";
import type { InsertBankAccount } from "@shared/schema";
import { WaRule, WaChat } from "../accounts/accountTypes";
import type { StatementSendInput } from "../accounts/AccountStatementViewTypes";
import { useAccountsLegacyDialogsModel } from "./useAccountsLegacyDialogsModel";
import { DEFAULT_WA_RULE } from "./useAccountsLegacyModelConstants";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";

function bankAccountActions(d: ReturnType<typeof useAccountsLegacyDialogsModel>) {
  const onBankSubmit: SubmitHandler<Omit<InsertBankAccount, "companyId">> = (data) => {
    if (d.bankToEdit) {
      d.updateBankMutation.mutate({ id: d.bankToEdit.id, ...data });
    } else {
      d.createBankMutation.mutate(data);
    }
  };

  const handleDeleteBankAccount = () => {
    if (d.bankToEdit) d.deleteBankMutation.mutate(d.bankToEdit.id);
  };

  return { onBankSubmit, handleDeleteBankAccount };
}

export function useAccountsLegacyStatementSharing() {
  const d = useAccountsLegacyDialogsModel();

  const { onBankSubmit, handleDeleteBankAccount } = bankAccountActions(d);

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
      d.toast({
        title: "Unable to open WhatsApp rule",
        description: "Wait for the account rule to load or reopen the account.",
        variant: "destructive",
      });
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
        throw new Error("Account changed; reopen WhatsApp settings");
      const { enabled, whatsappChatId, sendOnPayment, sendOnReceipt, sendOnJournal } = rule;
      const res = await apiRequest("PUT", `${waRuleBase}/${selectedAccountId}/whatsapp-rule`, {
        accountType: selectedAccountType,
        enabled,
        whatsappChatId,
        sendOnPayment,
        sendOnReceipt,
        sendOnJournal,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      d.toast({ title: "WhatsApp rule saved" });
      setWaRuleDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: waRuleKey });
    },
    onError: (err: ClientErrorLike) => {
      d.toast({ title: "Save failed", description: err?.message ?? "Unknown error", variant: "destructive" });
    },
  });

  const [statementReceipt, setStatementReceipt] = useState<{
    target: string;
    url: string;
    accountType: string;
    messageId: string;
    senderInstanceId: string;
  } | null>(null);
  const toast = d.toast;
  useEffect(() => {
    if (!statementReceipt || statementReceipt.target !== waTargetKey) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const check = async () => {
      if (cancelled) return;
      attempts++;
      try {
        const { url, accountType, messageId, senderInstanceId } = statementReceipt;
        const response = await apiRequest(
          "POST",
          url,
          { accountType, receipt: { messageId, senderInstanceId } },
          false,
          15_000
        );
        const result = await response.json();
        if (cancelled) return;
        if (result.deliveryStatus === "delivered" || result.deliveryStatus === "read") {
          toast({ title: "WhatsApp statement delivered" });
          setStatementReceipt(null);
          return;
        }
        if (result.deliveryStatus === "failed" || result.deliveryStatus === "yellowCard") {
          toast({
            title: "WhatsApp delivery failed or paused",
            description: "Check the configured GREEN API instance and recipient. Message ID: " + messageId,
            variant: "destructive",
          });
          setStatementReceipt(null);
          return;
        }
        if (result.deliveryStatus === "sent" && attempts === 1) {
          toast({
            title: "Statement sent to WhatsApp",
            description: "Delivery to the recipient is not confirmed yet.",
          });
        }
      } catch {
        // A failed receipt check never initiates another send.
      }
      if (cancelled) return;
      if (attempts >= 6) {
        toast({
          title: "WhatsApp delivery not yet confirmed",
          description: "Check GREEN API before resending. Message ID: " + statementReceipt.messageId,
        });
        setStatementReceipt(null);
        return;
      }
      timer = setTimeout(voidAsync(check), 20_000);
    };
    timer = setTimeout(voidAsync(check), 5_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [statementReceipt, waTargetKey, toast]);

  const sendWaStatementMutation = useMutation({
    mutationFn: async ({ accountId, startDate, endDate }: StatementSendInput) => {
      if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");
      const url =
        d.appMode === "factory"
          ? `/api/factory/accounts/${accountId}/send-statement-whatsapp`
          : `/api/accounts/${accountId}/send-statement-whatsapp`;
      if (!selectedAccountType || accountId !== selectedAccountId)
        throw new Error("Account changed; reopen the statement");
      const res = await apiRequest("POST", url, { accountType: selectedAccountType, startDate, endDate });
      if (!res.ok) throw new Error((await res.json()).message || "Send failed");
      const result = await res.json();
      if (result.success !== true || result.deliveryStatus !== "accepted")
        throw new Error("WhatsApp did not confirm queue acceptance");
      return { result, url, target: waTargetKey, accountType: selectedAccountType };
    },
    onSuccess: ({ result, url, target, accountType }) => {
      d.toast({
        title: "Statement queued by WhatsApp",
        description: "Delivery is being checked. Do not resend while pending.",
      });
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
    onError: (err: ClientErrorLike) => {
      d.toast({ title: "WhatsApp send failed", description: err?.message, variant: "destructive" });
    },
  });

  const printRef = useRef<HTMLDivElement>(null);
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: d.selectedAccount ? `Statement - ${d.selectedAccount.name}` : "Account Statement",
  });
  return {
    d,
    onBankSubmit,
    handleDeleteBankAccount,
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
