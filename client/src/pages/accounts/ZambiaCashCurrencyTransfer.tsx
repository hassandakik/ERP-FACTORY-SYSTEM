import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { API } from "@/lib/api/endpoints";

import {
  keyForAccount,
  validateZambiaTransfer,
  type Currency,
  type CashSummary,
  type RateRow,
} from "./zambiaTransferValidation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function ZambiaCashCurrencyTransfer() {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const { selectedCompany } = useCompany();
  const { displayCurrency, baseCurrency } = useCurrencyContext();
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const companyId = selectedCompany?.id;
  const enabled = !!companyId && baseCurrency === "USD" && displayCurrency === "ZMW";
  const canPost = recordChanges.allowed && hasRolePermission(currentUser?.role, "company.privileged");

  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [fromCurrency, setFromCurrency] = useState<Currency>("USD");
  const toCurrency: Currency = fromCurrency === "USD" ? "ZMW" : "USD";
  const [amount, setAmount] = useState("");
  const [transferDate, setTransferDate] = useState("");
  const [note, setNote] = useState("");
  const requestId = useRef<string | null>(null);

  const { data: daily } = useQuery<{ today: string }>({
    queryKey: ["/api/exchange-rates/check-today", companyId, "currency-transfer"],
    queryFn: async () => {
      const result = await fetch("/api/exchange-rates/check-today?companyId=" + companyId, { credentials: "include" });
      if (!result.ok) throw new Error("Cannot load Zambia's business date");
      return result.json();
    },
    enabled,
  });
  useEffect(() => {
    setSource("");
    setDestination("");
    setAmount("");
    setTransferDate("");
    requestId.current = null;
  }, [companyId]);
  useEffect(() => {
    if (daily?.today && !transferDate) setTransferDate(daily.today);
  }, [daily?.today, transferDate]);

  const { data: summary } = useQuery<CashSummary>({
    queryKey: ["/api/accounts/multi-currency/cash-bank-revaluation", companyId, "zambia-transfer"],
    queryFn: async () => {
      const res = await fetch("/api/accounts/multi-currency/cash-bank-revaluation", { credentials: "include" });
      if (!res.ok) throw new Error("Unable to load cash and bank balances");
      return res.json();
    },
    enabled: enabled && canPost,
    staleTime: 0,
  });
  const { data: historicalRate, isFetching: rateLoading } = useQuery<RateRow>({
    queryKey: ["/api/exchange-rates/latest", companyId, "USD", "ZMW", transferDate, "currency-transfer"],
    queryFn: async () => {
      const args = new URLSearchParams({
        companyId: String(companyId),
        fromCurrency: "USD",
        toCurrency: "ZMW",
        asOf: transferDate,
      });
      const res = await fetch("/api/exchange-rates/latest?" + args, { credentials: "include" });
      if (!res.ok) throw new Error("Cannot fetch historical company rate");
      return res.json();
    },
    enabled: enabled && !!transferDate,
    staleTime: 0,
  });

  const accounts = summary?.accounts ?? [];
  const { fromAccount, toAccount, numberAmount, validAmount, toAmount, available, valid } = validateZambiaTransfer({
    accounts,
    source,
    destination,
    amount,
    fromCurrency,
    historicalRate,
    rateLoading,
    transferDate,
    daily,
    canPost,
    enabled,
  });

  const mutate = useMutation({
    mutationFn: async () => {
      if (!valid || !fromAccount || !toAccount || !historicalRate) throw new Error("Transfer details are not valid.");
      if (!requestId.current) requestId.current = crypto.randomUUID();
      const res = await apiRequest("POST", "/api/accounts/multi-currency/zambia-transfer", {
        from: { kind: fromAccount.accountKind, id: fromAccount.id },
        to: { kind: toAccount.accountKind, id: toAccount.id },
        fromCurrency,
        toCurrency,
        amount,
        rate: historicalRate.rate,
        transferDate,
        clientRequestId: requestId.current,
        description: note.trim() || null,
      });
      return res.json() as Promise<{ voucherNumber: string; replayed: boolean }>;
    },
    onSuccess: (posted) => {
      toast({
        title: posted.replayed ? t("accounts.previouslyPosted") : t("accounts.currencyTransfer"),
        description: "Voucher " + posted.voucherNumber,
      });
      requestId.current = null;
      setAmount("");
      void queryClient.invalidateQueries({ queryKey: ["/api/accounts/multi-currency"] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
    },
    onError: (error: Error) => {
      toast({ title: t("accounts.transferNotPosted"), description: error.message, variant: "destructive" });
      // Preserve the same clientRequestId on retry to prevent double posting
      // when a network failure follows a successful database commit.
    },
  });

  if (!enabled || !canPost) return null;
  const renderButton = () => (
    <Button
      disabled={!valid || mutate.isPending}
      onClick={() => mutate.mutate()}
      data-testid="button-post-zambia-cash-transfer"
    >
      {mutate.isPending ? t("accounts.postingTransfer") : t("accounts.postCurrencyTransfer")}
    </Button>
  );
  return (
    <Card data-testid="zambia-cash-currency-transfer">
      <CardHeader>
        <CardTitle className="text-base">{t("accounts.usdZmwCashBank")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">{t("accounts.convertsBetweenCash")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>{t("accounts.fundsLeaving")}</Label>
            <UnifiedAccountPicker
              options={accounts.map((a) => ({ value: keyForAccount(a), name: a.name }))}
              value={source}
              onChange={(v) => {
                setSource(v);
                requestId.current = null;
              }}
              placeholder={t("accounts.sourceCashBank")}
              ariaLabel="Source cash or bank account"
            />
            {source && (
              <p className="text-xs text-muted-foreground" data-testid="zambia-transfer-source-balance">
                {tNode("accounts.available", {
                  fromCurrency,
                  nativeBalancesByCurrency: fromAccount?.nativeBalancesByCurrency[fromCurrency] ?? "0",
                })}
              </p>
            )}
          </div>
          <div className="space-y-1">
            <Label>{t("accounts.fundsArriving")}</Label>
            <UnifiedAccountPicker
              options={accounts.map((a) => ({ value: keyForAccount(a), name: a.name }))}
              value={destination}
              onChange={(v) => {
                setDestination(v);
                requestId.current = null;
              }}
              placeholder={t("accounts.destinationCashBank")}
              ariaLabel="Destination cash or bank account"
            />
          </div>
          <SourceCurrencySelect
            value={fromCurrency}
            onChange={(v) => {
              setFromCurrency(v);
              requestId.current = null;
            }}
          />
          <div className="space-y-1">
            <Label htmlFor="zambia-transfer-date">{t("accounts.transferDate")}</Label>
            <Input
              id="zambia-transfer-date"
              type="date"
              value={transferDate}
              max={daily?.today}
              onChange={(e) => {
                setTransferDate(e.target.value);
                requestId.current = null;
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="zambia-transfer-amount">{tNode("accounts.sourceAmount", { fromCurrency })}</Label>
            <Input
              id="zambia-transfer-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                requestId.current = null;
              }}
              placeholder="0.00"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="zambia-transfer-purpose">{t("accounts.purposeOptional")}</Label>
            <Input
              id="zambia-transfer-purpose"
              value={note}
              maxLength={400}
              onChange={(e) => {
                setNote(e.target.value);
                requestId.current = null;
              }}
              placeholder={t("accounts.cashExchanged")}
            />
          </div>
        </div>
        <p className="text-sm" data-testid="zambia-transfer-preview">
          {transferPreview(rateLoading, historicalRate, toAmount, toCurrency)}
        </p>
        {fromAccount?.totalsProvisional && <p className="text-sm text-destructive">{t("accounts.resolveSource")}</p>}
        {validAmount && available < numberAmount && (
          <p className="text-sm text-destructive">{tNode("accounts.insufficientNative", { fromCurrency })}</p>
        )}
        {renderButton()}
      </CardContent>
    </Card>
  );
}
function SourceCurrencySelect({ value, onChange }: { value: Currency; onChange: (v: Currency) => void }) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className="space-y-1">
      <Label htmlFor="zambia-transfer-currency">{t("accounts.sourceCurrency")}</Label>
      <Select value={value} onValueChange={(v) => onChange(v as Currency)}>
        <SelectTrigger id="zambia-transfer-currency">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="USD">{t("accounts.usdZmw")}</SelectItem>
          <SelectItem value="ZMW">{t("accounts.zmwUsd")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

function transferPreview(
  rateLoading: boolean,
  historicalRate: RateRow | undefined,
  toAmount: string | null,
  toCurrency: Currency
) {
  return rateLoading
    ? "Loading approved rate…"
    : historicalRate?.rate
      ? `1 USD = ${historicalRate.rate} ZMW · Destination receives ${toAmount ?? "—"} ${toCurrency}`
      : "No approved USD/ZMW rate for the selected date. Transfer is blocked.";
}
