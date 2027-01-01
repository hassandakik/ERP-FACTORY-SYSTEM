// Extracted from ./CurrencyContext.tsx
import { useCallback, useEffect, useState } from "react";
import { sessionKeys } from "@/lib/queryKeys";
import { useQuery } from "@tanstack/react-query";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import {
  allowedCompanyCurrency,
  currencyPreferenceScope,
  legacyCfaCurrencyPreference,
  readScopedCurrencyPreference,
  saveLegacyCfaCurrencyPreference,
  saveScopedCurrencyPreference,
} from "@/lib/currencyPreference";
import { isSupportedAccountingCurrency, normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import type { Company, UserPreferences } from "@shared/schema";
import type { Serialized } from "@shared/apiTypes";
import { type Currency } from "./CurrencyContextValueProvider";
import { clientLog } from "@/lib/clientLog";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

/**
 * `/api/user-preferences` returns the saved row when one exists and a bare
 * `{ dateFormat }` default when it does not, so every other field is optional
 * on the wire even though the column is NOT NULL in the table.
 */
type UserPreferencesResponse = Partial<Serialized<UserPreferences>> & { dateFormat: string };

export function useCurrencyProviderState() {
  const { selectedCompany } = useCompany();
  const { data: authenticatedUser } = useQuery(authenticatedUserQueryOptions());
  const { data: userPrefs } = useQuery<UserPreferencesResponse>({
    queryKey: sessionKeys.userPreferences(),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  // The saved user preference in the legacy API is *global*. Read/write it
  // only for an existing CFA company to preserve Mali behavior. Other company
  // choices are stored per authenticated user and per company in the browser.
  const saveLegacyCfaPreference = useSaveAction({
    mutationFn: async (currency: Currency) => {
      await apiRequest("PUT", "/api/user-preferences", { preferredCurrency: currency });
    },
    invalidate: [sessionKeys.userPreferences()],
    errorTitle: shownOnScreen,
  });

  const companyId = selectedCompany?.id ?? null;
  const { data: company, isLoading: isLoadingCompanyQuery } = useQuery<Serialized<Company>>({
    queryKey: sessionKeys.company(companyId),
    enabled: !!companyId,
  });
  const isLoadingCompany = !companyId || isLoadingCompanyQuery || !company;
  const baseCurrency = normalizeAccountingCurrencyAlias(company?.baseCurrency || "USD");
  const configuredDisplay =
    company?.displayCurrency && company.displayCurrency !== "none"
      ? normalizeAccountingCurrencyAlias(company.displayCurrency)
      : null;
  const displayCurrency = getDisplayCurrency(configuredDisplay, baseCurrency);
  const isMultiCurrency = !!displayCurrency;
  const companyCurrency = (value: string): value is Currency => isSupportedAccountingCurrency(value);
  const defaultCurrency: Currency = getDefaultCurrency(displayCurrency, baseCurrency, companyCurrency);

  const authenticatedId = authenticatedUser?.id;
  const scope = getScope(companyId, authenticatedId);
  const [choice, setChoice] = useState<{ scope: string; currency: Currency } | null>(null);
  const activeChoiceScope = scope ?? (companyId ? "unpersisted-company:" + companyId : null);

  const allowed = (value: string | null | undefined): value is Currency =>
    !!value && companyCurrency(value) && allowedCompanyCurrency(value, baseCurrency, displayCurrency);

  // Resolving this value from the CURRENT scope means even the first render
  // following a company switch cannot display the old company's currency.
  const savedChoice = readScopedCurrencyPreference(scope);
  const legacyPreference =
    displayCurrency === "CFA" || baseCurrency === "CFA"
      ? legacyCfaCurrencyPreference(userPrefs?.preferredCurrency)
      : null;
  const resolveSelectedCurrency = () =>
    activeChoiceScope && choice?.scope === activeChoiceScope && allowed(choice.currency)
      ? choice.currency
      : allowed(savedChoice)
        ? savedChoice
        : allowed(legacyPreference)
          ? legacyPreference
          : defaultCurrency;
  const selectedCurrency: Currency = resolveSelectedCurrency();
  // A change in another browser tab updates this tab without changing the
  // active company or cross-loading stale preferences into the next company.
  const [storageRevision, setStorageRevision] = useState(0);
  useEffect(() => {
    if (!scope) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === scope) {
        setChoice((previous) => (previous?.scope === scope ? null : previous));
        setStorageRevision((n) => n + 1);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [scope]);
  // storageRevision ensures a re-render on a same-scope cross-tab update.
  void storageRevision;

  const { data: rateData, isLoading: isLoadingRate } = useQuery<{ rate: string | number } | null>({
    queryKey: ["/api/exchange-rates/latest", companyId, baseCurrency, displayCurrency],
    queryFn: async () => {
      if (!companyId || !displayCurrency) return null;
      const params = new URLSearchParams({
        companyId: String(companyId),
        fromCurrency: baseCurrency,
        toCurrency: displayCurrency,
      });
      const res = await fetch("/api/exchange-rates/latest?" + params.toString(), { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!companyId && !!displayCurrency && !isLoadingCompany,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  const parsedRate = Number(rateData?.rate);
  const exchangeRate = getExchangeRate(displayCurrency, rateData, parsedRate);
  const hasExchangeRate = !displayCurrency || exchangeRate !== null;

  useEffect(() => {
    if (displayCurrency && !isLoadingCompany && !isLoadingRate && !hasExchangeRate) {
      clientLog.warn(
        "[Currency] Missing company rate for " +
          baseCurrency +
          "/" +
          displayCurrency +
          "; ZMW transactions cannot be converted."
      );
    }
  }, [displayCurrency, baseCurrency, isLoadingCompany, isLoadingRate, hasExchangeRate]);

  const { mutate: saveLegacyCfaPreferenceRemote } = saveLegacyCfaPreference;
  // Stable between renders unless the company's currencies change, so the
  // currency context value does not change identity on unrelated renders.
  const setCurrency = useCallback(
    (currency: Currency) => {
      const isAllowed =
        isSupportedAccountingCurrency(currency) && allowedCompanyCurrency(currency, baseCurrency, displayCurrency);
      if (isLoadingCompany || !isAllowed) return;
      if (activeChoiceScope) setChoice({ scope: activeChoiceScope, currency });
      if (scope) saveScopedCurrencyPreference(scope, currency);
      // Keep the original CFA-only global preference behavior (legacy browser
      // key and backend preference); ZMW never writes a global preference that
      // could overwrite Mali's selection.
      if ((displayCurrency === "CFA" || baseCurrency === "CFA") && (currency === "USD" || currency === "CFA")) {
        saveLegacyCfaCurrencyPreference(currency);
        saveLegacyCfaPreferenceRemote(currency);
      }
    },
    [isLoadingCompany, baseCurrency, displayCurrency, activeChoiceScope, scope, saveLegacyCfaPreferenceRemote]
  );
  return {
    isLoadingCompany,
    baseCurrency,
    displayCurrency,
    isMultiCurrency,
    selectedCurrency,
    isLoadingRate,
    exchangeRate,
    hasExchangeRate,
    setCurrency,
  };
}

function getExchangeRate(
  displayCurrency: string | null,
  rateData: { rate: string | number } | null | undefined,
  parsedRate: number
) {
  return displayCurrency && rateData && Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : null;
}

function getScope(companyId: number | null, authenticatedId: string | number | undefined) {
  return companyId && authenticatedId !== undefined && authenticatedId !== null
    ? currencyPreferenceScope(companyId, String(authenticatedId))
    : null;
}

function getDefaultCurrency(
  displayCurrency: string | null,
  baseCurrency: string,
  companyCurrency: (value: string) => value is Currency
) {
  return displayCurrency === "USD" && baseCurrency !== "USD"
    ? "USD"
    : companyCurrency(baseCurrency)
      ? baseCurrency
      : "USD";
}

function getDisplayCurrency(configuredDisplay: string | null, baseCurrency: string) {
  return configuredDisplay && configuredDisplay !== baseCurrency ? configuredDisplay : null;
}
