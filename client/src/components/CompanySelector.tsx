import { useCompany, type Company } from "@/contexts/CompanyContext";
import { AlertTriangle, Check, ChevronDown, Layers, WifiOff } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { searchAny } from "@shared/searchNormalization";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { OFFLINE_PAGE_READS_ENABLED } from "@/lib/offlineReadFeature";
import { enqueueRequest } from "@/lib/offlineQueue";
import { getTypeMeta, CompanyAvatar, getErrorMessage } from "./CompanySelectorParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

export function CompanySelector({ showMobileName = false }: { showMobileName?: boolean } = {}) {
  const { t: mt } = useModuleTranslation(shellCatalog);
  const { selectedCompany, companies, isLoading, error: companyError, selectCompany } = useCompany();
  const { isOnline } = useConnectivity();
  const { t } = useApplicationLanguage();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const firstOptionRef = useRef<HTMLDivElement>(null);
  const mobileStatusLabelClassName = showMobileName ? "max-w-28 truncate text-xs sm:max-w-36" : "hidden sm:inline";
  const singleCompanyLabelClassName = showMobileName
    ? "max-w-28 truncate text-xs sm:max-w-[120px]"
    : "hidden max-w-[120px] truncate sm:inline";
  const selectorClassName = `h-10 min-w-0 gap-1 px-1.5 sm:h-8 sm:max-w-32 sm:pe-1.5 ${
    showMobileName ? "max-w-40" : "max-w-18"
  }`;
  const selectorLabelClassName = showMobileName
    ? "max-w-27 truncate text-xs sm:max-w-[72px]"
    : "hidden max-w-[72px] truncate text-xs sm:inline";

  const handleCompanyChange = async (company: Company) => {
    if (company.id === selectedCompany?.id || isLoading) return;
    if (OFFLINE_PAGE_READS_ENABLED && (!isOnline || navigator.onLine === false)) {
      toast({
        title: mt("shell.reconnectToSwitchCompanies"),
        description: mt("shell.whileOfflineOpenA"),
      });
      return;
    }

    try {
      const switched = await selectCompany(company, isOnline ? undefined : { offline: true });
      if (!switched) {
        toast({
          title: mt("shell.failedToSwitchCompany"),
          description: mt("shell.theServerDidNot"),
          variant: "destructive",
        });
        return;
      }

      if (!isOnline) {
        const body = JSON.stringify({ companyId: company.id });
        enqueueRequest("/api/auth/set-company", "POST", body, mt("shell.switchTo", { name: company.name }));
        toast({
          title: mt("shell.switchedTo", { name: company.name }),
          description: mt("shell.theLocalWorkspaceChanged"),
        });
        return;
      }

      toast({ title: mt("shell.switchedTo", { name: company.name }) });
    } catch (error: unknown) {
      toast({
        title: mt("shell.failedToSwitchCompany"),
        description: getErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  if (companyError) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled
        data-testid="button-company-selector-error"
        aria-label={mt("shell.companyDataUnavailable")}
        title={companyError.message}
        className="h-10 gap-1.5 px-2 text-destructive sm:h-8"
      >
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className={mobileStatusLabelClassName}>{mt("shell.companyUnavailable")}</span>
      </Button>
    );
  }

  if (isLoading || !selectedCompany) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled
        data-testid="button-company-selector"
        aria-label={t("company.loadingSelector")}
        className="h-10 gap-1.5 px-2 sm:h-8"
      >
        <span className="h-5 w-5 shrink-0 animate-pulse rounded-md bg-muted" />
        <span className={mobileStatusLabelClassName}>{mt("shell.loading")}</span>
      </Button>
    );
  }

  const activeType = selectedCompany.companyType;
  const query = searchTerm.trim();
  const filteredCompanies = companies.filter((company) =>
    searchAny(query, `${company.name} ${getTypeMeta(company.companyType).label}`)
  );

  if (companies.length <= 1) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled
        data-testid="button-company-selector"
        title={selectedCompany.name}
        className="h-10 gap-1.5 px-2 sm:h-8"
      >
        {/* Name from content, not aria-label: the visible initials and company name must be
            part of the accessible name (WCAG 2.5.3, axe label-content-name-mismatch). */}
        <span className="sr-only">{[t("company.current"), selectedCompany.name].join(": ")}</span>
        <CompanyAvatar name={selectedCompany.name} type={activeType} />
        <span className={singleCompanyLabelClassName} aria-hidden="true">
          {selectedCompany.name}
        </span>
      </Button>
    );
  }

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) setSearchTerm("");
        else window.setTimeout(() => searchInputRef.current?.focus(), 0);
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          data-testid="button-company-selector"
          title={selectedCompany.name}
          className={selectorClassName}
        >
          <span className="sr-only">
            {[[t("company.current"), selectedCompany.name].join(": "), t("company.openSwitcher")].join(". ")}
          </span>
          {isOnline ? (
            <CompanyAvatar name={selectedCompany.name} type={activeType} />
          ) : (
            <WifiOff className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <span className={selectorLabelClassName} aria-hidden="true">
            {selectedCompany.name}
          </span>
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={10}
        collisionPadding={8}
        data-testid="workspace-switcher-content"
        className="relative isolate flex max-h-[min(34rem,calc(var(--app-viewport-height)-1rem))] w-[min(22rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-[19px] border border-slate-200/80 bg-[linear-gradient(145deg,rgba(248,251,255,.99),rgba(241,245,255,.99)_60%,rgba(244,248,255,.99))] p-0 text-foreground shadow-[0_18px_48px_-16px_rgba(41,76,153,.35),0_3px_12px_rgba(40,64,135,.09)] backdrop-blur-xl dark:border-indigo-300/15 dark:bg-[linear-gradient(145deg,rgba(13,24,50,.99),rgba(23,24,56,.99)_60%,rgba(22,36,59,.99))] dark:shadow-[0_18px_55px_-18px_rgba(0,0,0,.75),0_0_24px_rgba(107,84,230,.08)]"
      >
        <SwitcherBackdrop />
        <div className="relative shrink-0 border-b border-slate-200/70 px-3.5 pb-3 pt-3 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px] border border-blue-200/80 bg-[linear-gradient(135deg,#fff,#dce7ff_60%,#ddeaff)] text-blue-600 shadow-[0_3px_10px_rgba(74,100,174,.12)] dark:border-indigo-300/20 dark:bg-[linear-gradient(135deg,#34466f,#252a5d)] dark:text-blue-300">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 text-[12px] font-bold uppercase tracking-[.075em] text-foreground">
              {mt("shell.switchWorkspace")}
            </div>
            <div
              className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-[0_3px_9px_rgba(86,99,230,.2)]"
              aria-label={mt("shell.workspaces", { count: String(companies.length) })}
            >
              {companies.length}
            </div>
          </div>
          <SearchField
            ref={searchInputRef}
            wrapperClassName="mt-2.5"
            data-testid="workspace-switcher-search"
            aria-label={mt("shell.searchWorkspaces")}
            autoComplete="off"
            placeholder={mt("shell.searchWorkspace")}
            value={searchTerm}
            onValueChange={setSearchTerm}
            propagateEscape
            onKeyDown={(event) => {
              if (["ArrowDown", "ArrowUp", "Enter"].includes(event.key) && filteredCompanies.length) {
                event.preventDefault();
                event.stopPropagation();
                firstOptionRef.current?.focus();
              } else if (event.key !== "Escape" && event.key !== "Tab") {
                // Keep Radix menu typeahead from intercepting search input text.
                event.stopPropagation();
              }
            }}
            className="h-9 rounded-xl border-slate-200/90 bg-white/60 text-[13px] text-foreground shadow-[inset_0_1px_3px_rgba(62,78,150,.05)] placeholder:text-muted-foreground focus-visible:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-400/30 dark:border-white/15 dark:bg-white/[.07] dark:text-white dark:focus-visible:border-blue-400"
          />
          {!isOnline && (
            <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-warning-soft-border bg-amber-50/80 px-2.5 py-2 text-[11px] text-warning-soft-foreground dark:bg-amber-500/10">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              {mt("shell.offlineSwitchWillSync")}
            </div>
          )}
        </div>

        <div
          role="group"
          aria-label={mt("shell.availableWorkspaces")}
          className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-2.5 pb-2.5 pt-2.5 [scrollbar-color:#a8b8de_transparent] [scrollbar-width:thin] dark:[scrollbar-color:#576489_transparent] sm:px-3"
        >
          {filteredCompanies.length === 0 && (
            <div className="px-3 py-8 text-center text-sm text-muted-foreground">
              {mt("shell.noMatchingWorkspaces")}
            </div>
          )}
          {filteredCompanies.map((company, index) => {
            const { color, label } = getTypeMeta(company.companyType);
            const isActive = company.id === selectedCompany.id;

            return (
              <DropdownMenuItem
                key={company.id}
                ref={index === 0 ? firstOptionRef : undefined}
                onClick={() => void handleCompanyChange(company)}
                onKeyDown={(event) => {
                  if (index === 0 && event.key === "ArrowUp") {
                    event.preventDefault();
                    event.stopPropagation();
                    searchInputRef.current?.focus();
                  }
                }}
                data-testid={`company-option-${company.id}`}
                aria-current={isActive ? "true" : undefined}
                className={`relative min-h-[48px] cursor-pointer gap-2.5 rounded-[13px] border px-2.5 py-1.5 outline-none transition-[background-color,border-color,box-shadow] duration-150 focus:bg-blue-100/85 focus:text-foreground dark:focus:bg-white/15 dark:focus:text-white ${
                  isActive
                    ? "border-blue-500/75 text-foreground shadow-[0_0_0_1px_rgba(59,130,246,.18),0_3px_12px_rgba(99,102,241,.09)] dark:border-blue-400/75 dark:bg-[linear-gradient(100deg,rgba(37,82,165,.40),rgba(54,91,151,.38))] dark:text-white dark:shadow-[0_0_0_1px_rgba(96,165,250,.16),0_3px_12px_rgba(76,68,177,.12)]"
                    : "border-slate-200/75 bg-white/45 text-foreground hover:border-blue-300/80 hover:bg-blue-50/85 dark:border-white/10 dark:bg-white/[.045] dark:hover:border-blue-400/35 dark:hover:bg-white/[.09]"
                }`}
              >
                <CompanyAvatar name={company.name} type={company.companyType} size="md" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[12px] font-semibold leading-tight sm:text-[13px]">
                    {company.name}
                  </span>
                  <span className="text-[10px] font-medium leading-tight dark:brightness-125" style={{ color }}>
                    {label}
                  </span>
                </div>
                {isActive && (
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-500 text-white shadow-[0_2px_8px_rgba(59,102,234,.25)] ring-1 ring-white/65 dark:ring-white/20"
                    aria-label={mt("shell.currentWorkspace")}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  </span>
                )}
              </DropdownMenuItem>
            );
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SwitcherBackdrop() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -end-12 -z-10 h-48 w-48 rounded-full bg-violet-300/25 blur-3xl dark:bg-violet-500/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -start-20 top-24 -z-10 h-44 w-44 rounded-full bg-sky-300/25 blur-3xl dark:bg-blue-500/10"
      />
    </>
  );
}
