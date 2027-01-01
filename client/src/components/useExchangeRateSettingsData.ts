// Extracted from ./ExchangeRateSettings.tsx
import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { companyRateValueSchema, companyRateDateSchema } from "@shared/companyRatePolicy";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { canEditExchangeRates } from "@/lib/exchangeRateEditors";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { fxRevaluationSummary, readFxRevaluation, refreshAfterFxRevaluation } from "@/lib/fxRevaluationSummary";
import { exchangeRateReadModels } from "@/lib/invalidateExchangeRateReadModels";
import { useCompany } from "@/contexts/CompanyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { Company, ExchangeRate } from "@shared/schema";
import type { Serialized } from "@shared/apiTypes";
import { currencyText as t, currencyText } from "@/i18n/catalog/currency";
import { useSaveAction } from "@/hooks/use-save-action";

const exchangeRateFormSchema = z.object({
  rate: companyRateValueSchema,
  effectiveDate: companyRateDateSchema,
});

export type ExchangeRateFormData = z.infer<typeof exchangeRateFormSchema>;

/** The rate is saved; the balances revalued with it, or why they were not. */
function rateSavedToast(fxRevaluation: Parameters<typeof fxRevaluationSummary>[0]) {
  const revaluation = fxRevaluationSummary(fxRevaluation);
  return {
    title: t("currency.exchangeRateSaved"),
    description: t("currency.nativeBalances", { description: revaluation.description }),
    ...(revaluation.problem ? { variant: "destructive" as const } : {}),
  };
}

export function useExchangeRateSettingsData() {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const { formatDisplayDate } = useDateFormat();
  const [showForm, setShowForm] = useState(false);
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  const canEditRate = canEditExchangeRates(currentUser?.role);

  const form = useForm<ExchangeRateFormData>({
    resolver: zodResolver(exchangeRateFormSchema),
    defaultValues: {
      rate: "",
      effectiveDate: "",
    },
  });

  const { data: company } = useQuery<Serialized<Company>>({
    queryKey: [`/api/companies/${selectedCompany?.id}`],
    enabled: !!selectedCompany?.id,
  });

  const activeCompanyId = selectedCompany?.id;
  const baseCurrency = company?.baseCurrency;
  const displayCurrency = company?.displayCurrency;
  const hasPair = !!activeCompanyId && !!baseCurrency && !!displayCurrency && displayCurrency !== "none";

  const { data: todayRateCheck } = useQuery<{ today: string; hasRate: boolean; missingRate?: boolean }>({
    queryKey: ["/api/exchange-rates/check-today", activeCompanyId],
    queryFn: async () => {
      const res = await fetch(`/api/exchange-rates/check-today?companyId=${activeCompanyId}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(currencyText("currency.cannotLoadCompanyBusiness"));
      return res.json();
    },
    enabled: hasPair,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  // The business date comes from the server's company timezone, not from the
  // browser clock. Do not provide a guessed date if it is unavailable.
  useEffect(() => {
    if (todayRateCheck?.today && !form.formState.dirtyFields.effectiveDate) {
      form.setValue("effectiveDate", todayRateCheck.today);
    }
  }, [todayRateCheck?.today, form]);

  // A company switch discards the previous company's unsaved rate draft.
  useEffect(() => {
    form.reset({ rate: "", effectiveDate: "" });
    setShowForm(false);
  }, [activeCompanyId, form]);

  const { data: exchangeRates = [], isLoading } = useQuery<Serialized<ExchangeRate>[]>({
    queryKey: ["/api/exchange-rates", activeCompanyId, baseCurrency, displayCurrency],
    queryFn: async () => {
      const query = new URLSearchParams({
        companyId: String(activeCompanyId),
        fromCurrency: baseCurrency || "",
        toCurrency: displayCurrency || "",
      });
      const res = await fetch(`/api/exchange-rates?${query.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error(currencyText("currency.failedToLoadExchange"));
      return res.json();
    },
    enabled: hasPair,
  });

  const { data: latestRate } = useQuery<Serialized<ExchangeRate> | null>({
    queryKey: ["/api/exchange-rates/latest", activeCompanyId, baseCurrency, displayCurrency],
    queryFn: async () => {
      const query = new URLSearchParams({
        companyId: String(activeCompanyId),
        fromCurrency: baseCurrency || "",
        toCurrency: displayCurrency || "",
      });
      const res = await fetch(`/api/exchange-rates/latest?${query.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error(currencyText("currency.failedToLoadExchange2"));
      return res.json();
    },
    enabled: hasPair,
    refetchOnWindowFocus: true,
  });

  const createRateMutation = useSaveAction({
    mutationFn: async (data: ExchangeRateFormData) => {
      if (!canEditRate || !hasPair || !todayRateCheck?.today) {
        throw new Error(currencyText("currency.companyExchangeRateSettings"));
      }
      const savedCompanyId = Number(activeCompanyId);
      // Capture the company at submission time: a later company switch must
      // not invalidate a different company's rate cache.
      const response = await apiRequest("POST", "/api/exchange-rates", {
        fromCurrency: baseCurrency,
        toCurrency: displayCurrency,
        rate: data.rate,
        effectiveDate: data.effectiveDate,
      });
      return {
        response,
        savedCompanyId,
        savedDate: data.effectiveDate,
        fxRevaluation: await readFxRevaluation(response),
      };
    },
    invalidate: ({ savedCompanyId }) => exchangeRateReadModels(savedCompanyId),
    waitForRefresh: true,
    success: ({ fxRevaluation }) => rateSavedToast(fxRevaluation),
    onSaved: ({ savedCompanyId, savedDate, fxRevaluation }) => {
      refreshAfterFxRevaluation(fxRevaluation);
      // Don't reset an in-progress draft for a different company if the user
      // switched while this request was in flight.
      if (Number(activeCompanyId) === savedCompanyId) {
        form.reset({ rate: "", effectiveDate: todayRateCheck?.today || savedDate });
        setShowForm(false);
      }
    },
    errorTitle: t("currency.saveFailed"),
  });
  return {
    toast,
    formatDisplayDate,
    showForm,
    setShowForm,
    canEditRate,
    form,
    company,
    baseCurrency,
    displayCurrency,
    todayRateCheck,
    exchangeRates,
    isLoading,
    latestRate,
    createRateMutation,
  };
}
