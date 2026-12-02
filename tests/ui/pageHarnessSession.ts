/**
 * Session state for `renderPage` (./pageHarness.tsx): who is signed in, which
 * company and location are active, what they may do, and which language and
 * currency the screen shows. Everything here is plain data so a test can say
 * `renderPage(<Page />, { role: "View Only", currency: { base: "USD", display: "CFA", rate: 600 } })`
 * and get the same answers the server would give for that session, both as
 * fake API routes and as already-resolved query cache entries.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";
import type { Company } from "@/contexts/CompanyContext";
import type { Location } from "@/contexts/LocationContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { currencyPreferenceScope, saveScopedCurrencyPreference } from "@/lib/currencyPreference";
import type { FakeApi } from "./fakeApi";
import { factoryFullAccess } from "./pageMocks";

/** Company roles the app distinguishes (see client/src/hooks/useCan.ts). */
export type HarnessRole =
  | "Developer"
  | "Admin"
  | "Manager"
  | "Accountant"
  | "Normal User"
  | "View Only"
  | "Create Only"
  | "ERP Tester"
  | (string & {});

export interface HarnessCurrency {
  /** Company base (books) currency. Default USD. */
  base?: string;
  /** Optional second display currency configured on the company. */
  display?: string | null;
  /** Rate from base to display currency, as /api/exchange-rates/latest returns it. */
  rate?: number;
  /** The currency the user has toggled the screen to. Default: the base currency. */
  selected?: string;
}

export interface HarnessSessionOptions {
  /** Active company role. Default "Admin". */
  role?: HarnessRole;
  /** Legacy feature permissions served by /api/my-permissions, featureKey → enabled. */
  permissions?: Record<string, boolean>;
  /** Fields merged into the active company (id 1, "Test Co", ERP). */
  company?: Partial<Company>;
  /** Active location; `null` (default) means "all locations". */
  location?: Partial<Location> | null;
  /** Fields merged into /api/auth/me (POS station, cash account, flags...). */
  user?: Record<string, unknown>;
  language?: ApplicationLanguage;
  currency?: HarnessCurrency;
  /** Response for /api/factory/my-access. Default: full access for the company. */
  factoryAccess?: Record<string, unknown>;
}

export interface HarnessSession {
  company: Company;
  location: Location | null;
  user: Record<string, unknown> & { id: string; username: string; role: string };
  permissionRows: Array<{ featureKey: string; enabled: boolean }>;
  language: ApplicationLanguage;
  currency: Required<Omit<HarnessCurrency, "display">> & { display: string | null };
  companyRecord: Record<string, unknown>;
  factoryAccess: Record<string, unknown>;
}

export function buildSession(options: HarnessSessionOptions = {}): HarnessSession {
  const role = options.role ?? "Admin";
  const base = options.currency?.base ?? "USD";
  const display = options.currency?.display ?? null;
  const company: Company = {
    id: 1,
    code: "TC",
    name: "Test Co",
    active: true,
    role,
    companyType: "erp",
    displayCurrency: display,
    ...options.company,
  };
  const location: Location | null =
    options.location === null || options.location === undefined
      ? null
      : { id: 1, code: "MAIN", name: "Main Store", city: null, state: null, country: null, ...options.location };
  return {
    company,
    location,
    user: {
      id: "test-user",
      username: "tester",
      role,
      currentRole: role,
      currentCompanyId: company.id,
      currentLocationId: location?.id ?? null,
      active: true,
      ...options.user,
    },
    permissionRows: Object.entries(options.permissions ?? {}).map(([featureKey, enabled]) => ({ featureKey, enabled })),
    language: options.language ?? "en",
    currency: { base, display, rate: options.currency?.rate ?? 1, selected: options.currency?.selected ?? base },
    companyRecord: {
      id: company.id,
      code: company.code,
      name: company.name,
      companyType: company.companyType,
      active: true,
      baseCurrency: base,
      displayCurrency: display,
      parentCompanyId: null,
    },
    factoryAccess: options.factoryAccess ?? {
      ...factoryFullAccess(),
      companyId: company.id,
      companyName: company.name,
    },
  };
}

function exchangeRateKey(session: HarnessSession) {
  return ["/api/exchange-rates/latest", session.company.id, session.currency.base, session.currency.display];
}

/** Session endpoints every authenticated screen may read. Tests can override any of them. */
export function registerSessionRoutes(api: FakeApi, session: HarnessSession): void {
  api.get("/api/auth/me", session.user);
  api.get("/api/user/companies", [
    {
      companyId: session.company.id,
      companyCode: session.company.code,
      companyName: session.company.name,
      companyActive: true,
      role: session.company.role,
      companyType: session.company.companyType,
      displayCurrency: session.currency.display,
    },
  ]);
  api.get("/api/companies/:id", session.companyRecord);
  api.get("/api/user-preferences", { dateFormat: "DD/MM/YYYY" });
  api.get("/api/language-preference", { preferredLanguage: session.language });
  api.get("/api/my-permissions", session.permissionRows);
  api.get("/api/factory/my-access", session.factoryAccess);
  api.get("/api/exchange-rates/latest", { rate: session.currency.rate });
}

/** Resolve the same answers in the cache up front, so the first render is the settled screen. */
export function seedSessionCache(client: QueryClient, session: HarnessSession): void {
  client.setQueryData(["/api/auth/me"], session.user);
  client.setQueryData(["/api/companies/" + session.company.id], session.companyRecord);
  client.setQueryData(["/api/user-preferences"], { dateFormat: "DD/MM/YYYY" });
  client.setQueryData(["/api/language-preference"], { preferredLanguage: session.language });
  client.setQueryData(companyQueryKey("/api/my-permissions", session.company.id), session.permissionRows);
  if (session.currency.display) client.setQueryData(exchangeRateKey(session), { rate: session.currency.rate });
}

/** Browser storage the providers read on mount: language, company and currency choice. */
export function seedSessionStorage(session: HarnessSession): void {
  window.localStorage.clear();
  window.localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, session.language);
  window.localStorage.setItem("selectedCompanyId", String(session.company.id));
  saveScopedCurrencyPreference(currencyPreferenceScope(session.company.id, session.user.id), session.currency.selected);
}
