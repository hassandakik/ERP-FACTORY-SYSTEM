/**
 * "Find Voucher" tab of the Accounts Overview page: a debounced voucher search
 * with its three empty/loading/no-result states and the result list.
 *
 * Split out of AccountsLegacy.tsx unchanged — results still navigate to the
 * Vouchers page on the tab that voucherTypeToTab resolves.
 */
import { useQuery } from "@tanstack/react-query";
import { getQueryFn } from "@/lib/queryClient";
import type { VoucherSearchResult } from "./useAccountsLegacyModelConstants";
import { ChevronRight, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SearchField } from "@/components/ui/search-field";
import { voucherTypeToTab } from "./utils";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";
import { EmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

function useVoucherSearch(model: AccountsLegacyModel) {
  const debouncedFindQuery = model.debouncedFindQuery.trim();
  const { data: voucherSearchResults = [], isLoading: voucherSearchLoading } = useQuery<VoucherSearchResult[]>({
    queryKey: ["/api/vouchers/search", model.selectedCompany?.id, model.appMode, debouncedFindQuery],
    queryFn: (context) =>
      getQueryFn<VoucherSearchResult[]>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/vouchers/search?q=${encodeURIComponent(debouncedFindQuery)}`],
      }),
    enabled: !!model.selectedCompany && !!debouncedFindQuery,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchInterval: false,
  });
  return { debouncedFindQuery, voucherSearchLoading, voucherSearchResults };
}

export function FindVoucherTab({ model }: { model: AccountsLegacyModel }) {
  const { t } = useModuleTranslation(accountsCatalog);
  const { debouncedFindQuery, voucherSearchLoading, voucherSearchResults } = useVoucherSearch(model);

  return (
    <div className="space-y-5">
      <SearchField
        placeholder={t("accounts.searchVoucherNumber")}
        value={model.findQuery}
        onValueChange={model.setFindQuery}
        data-testid="input-find-voucher"
        wrapperClassName="rounded-2xl shadow-sm"
        className="h-14 rounded-2xl border-border bg-white/90 ps-11 pe-12 text-sm shadow-sm transition-colors focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30 sm:h-14 dark:bg-card dark:focus-visible:border-blue-500"
        clearOnEscape
        autoFocus
      />

      {!debouncedFindQuery ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-slate-50/70 px-5 py-20 text-center text-muted-foreground dark:bg-card/70">
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-300">
            <FileText className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold text-foreground">{t("accounts.findAnyVoucher")}</p>
          <p className="mt-1 text-xs">{t("accounts.typeVoucherNumber")}</p>
        </div>
      ) : voucherSearchLoading ? (
        <SearchingSection />
      ) : voucherSearchResults.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={t("accounts.noVouchersFound")}
          description={t("accounts.tryDifferentNumber")}
          className="rounded-2xl py-20"
        />
      ) : (
        <div
          className="overflow-hidden rounded-2xl border border-border bg-white/90 shadow-sm divide-y divide-border dark:bg-card/95"
          aria-label={t("accounts.voucherSearchResults")}
        >
          {voucherSearchResults.map((v) => (
            <button
              key={v.id}
              type="button"
              data-testid={`button-voucher-result-${v.id}`}
              className="group flex w-full items-center gap-3 px-4 py-4 text-start transition-colors hover:bg-blue-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 sm:gap-4 sm:px-5 dark:hover:bg-blue-500/10"
              onClick={() =>
                model.navigate(`${model.modePrefix}/vouchers?edit=${v.id}&tab=${voucherTypeToTab(v.voucherType || "")}`)
              }
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600 dark:border-blue-400/15 dark:bg-blue-500/15 dark:text-blue-200">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="info" className="rounded-lg px-2 py-0.5 text-[11px] font-semibold">
                    {v.voucherType}
                  </Badge>
                  {v.locationName && <span className="text-xs text-muted-foreground">{v.locationName}</span>}
                </div>
                {v.description && <p className="mt-1 truncate text-sm font-medium text-foreground">{v.description}</p>}
              </div>
              <div className="ms-auto shrink-0 border-s border-border ps-3 text-end sm:min-w-36 sm:ps-5">
                <div className="text-base font-bold tabular-nums text-foreground">
                  {model.formatAmount(parseFloat(v.totalAmount || "0"))}
                  {v.currency && v.currency !== "USD" && (
                    <span className="text-xs text-muted-foreground ms-1">{v.currency}</span>
                  )}
                </div>
                <div className="mt-1 text-xs tabular-nums text-muted-foreground">
                  {model.formatDisplayDate(v.effectiveDate || v.voucherDate)}
                </div>
              </div>
              <ChevronRight
                className="hidden h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-blue-500 sm:block rtl:-scale-x-100"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SearchingSection() {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div
      className="flex items-center justify-center rounded-2xl border border-border bg-slate-50/70 py-16 text-sm text-muted-foreground dark:bg-card/70"
      role="status"
    >
      {t("accounts.searching")}
    </div>
  );
}
