import { useQuery } from "@tanstack/react-query";
import { useSearch } from "wouter";
import FactoryDocumentPriceComparison from "./document-price-comparison/FactoryDocumentPriceComparison";
import { PageHeader } from "@/components/PageHeader";
import FactoryProformas from "@/pages/factory/factory-proformas/FactoryProformas";
import FactoryInvoices from "@/pages/factory/factoryinvoices/FactoryInvoices";
import FactoryContainerLoadingScan from "@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan";
import FactoryPendingLoadings from "@/pages/factory/pendingloadings/FactoryPendingLoadings";
import FactoryPriorityScan from "@/pages/factory/priority-scan/FactoryPriorityScan";
import { FileText, Truck } from "lucide-react";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translatePriorityScanText } from "@/i18n/priorityScanTranslations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

type InvoicingTab = "proformas" | "invoices" | "loadings" | "pending" | "priority";
type TabDef = { key: InvoicingTab; label: string };
const ALL_INVOICING_TABS: readonly InvoicingTab[] = ["proformas", "invoices", "loadings", "pending", "priority"];

export default function FactoryInvoicing() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { selectedCompany } = useCompany();
  const search = new URLSearchParams(useSearch());
  const compareKind = search.get("compareKind");
  const compareId = Number(search.get("compareId"));
  const { language } = useApplicationLanguage();
  const priorityScanLabel = translatePriorityScanText("priorityScan", language);

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const hidden =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : [
          "hide_invoicing_proformas_tab",
          "hide_invoicing_invoices_tab",
          "hide_invoicing_loadings_tab",
          "hide_tab_loadings_pending",
        ];

  const showProformas = !hidden.includes("hide_invoicing_proformas_tab");
  const showInvoices = !hidden.includes("hide_invoicing_invoices_tab");
  const showLoadings = !hidden.includes("hide_invoicing_loadings_tab");

  const { data: settings } = useQuery({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    queryFn: async () => {
      const r = await fetch(API.factory.settings.path);
      return r.ok ? r.json() : {};
    },
    staleTime: 60000,
    enabled: showLoadings && Boolean(selectedCompany?.id),
  });
  const showPending =
    showLoadings && settings?.loadingsTabPendingEnabled !== false && !hidden.includes("hide_tab_loadings_pending");
  const showPriority = showPending;

  const allTabs: TabDef[] = [
    { key: "proformas", label: t("factory-setup.proformas") },
    { key: "invoices", label: t("factory-setup.invoices") },
    { key: "loadings", label: t("factory-setup.loading") },
    { key: "priority", label: priorityScanLabel },
  ];
  const tabs = allTabs.filter((tab) => {
    if (tab.key === "proformas") return showProformas;
    if (tab.key === "invoices") return showInvoices;
    if (tab.key === "loadings") return showLoadings;
    return showPriority;
  });

  const visibleTabKeys = tabs.map((tab) => tab.key);
  // The former pending tab remains an accepted deep link, not a second pill.
  const allowedTabKeys: InvoicingTab[] = showPending ? [...visibleTabKeys, "pending"] : visibleTabKeys;
  const accessReady = myAccess?.companyId === selectedCompany?.id;
  const [activeTab, setActiveTab] = useHubQueryState<InvoicingTab>({
    key: "tab",
    // Until access loads, keep a deep-linked tab instead of stripping it.
    allowedValues: accessReady ? allowedTabKeys : ALL_INVOICING_TABS,
    knownValues: ALL_INVOICING_TABS,
    defaultValue: visibleTabKeys[0] ?? "invoices",
  });

  if (!accessReady) return <LoadingSkeleton variant="page" className="p-4" />;

  if (mayCompare(compareKind, compareId, showProformas, showInvoices)) {
    return (
      <FactoryDocumentPriceComparison
        key={`${selectedCompany?.id}:${compareKind}:${compareId}`}
        kind={compareKind}
        id={compareId}
      />
    );
  }

  const loadingSelected = activeTab === "loadings" || activeTab === "pending";
  const pendingSelected = loadingSelected && showPending;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className={pendingSelected ? pendingHeader : standardHeader}>
        <InvoicingHeader activeTab={activeTab} pendingSelected={pendingSelected} />
        <FactorySectionsSection
          tabs={tabs}
          loadingSelected={loadingSelected}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
        />
      </div>

      <InvoiceWorkspace
        activeTab={activeTab}
        restricted={!tabs.length}
        showProformas={showProformas}
        showInvoices={showInvoices}
        pendingSelected={pendingSelected}
        scanSelected={activeTab === "loadings" && showLoadings && !showPending}
        showPriority={showPriority}
      />
    </div>
  );
}

function mayCompare(
  compareKind: string | null,
  compareId: number,
  showProformas: boolean,
  showInvoices: boolean
): compareKind is "proforma" | "invoice" {
  return (
    Number.isSafeInteger(compareId) &&
    compareId > 0 &&
    ((compareKind === "proforma" && showProformas) || (compareKind === "invoice" && showInvoices))
  );
}

const pendingHeader =
  "shrink-0 border-b border-sky-200/60 bg-slate-50 dark:border-sky-800/50 dark:bg-[hsl(var(--factory-hue)_63%_12%)]  ";
const standardHeader = "shrink-0 border-b border-border/70 bg-background";

function InvoicingHeader({ activeTab, pendingSelected }: { activeTab: InvoicingTab; pendingSelected: boolean }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div
      className={
        activeTab === "invoices"
          ? "mx-3 mt-2 rounded-2xl border border-blue-500/20 bg-emerald-500/[0.08] px-3 pt-3 dark:bg-[hsl(var(--factory-hue)_64%_12%)] sm:mx-4 sm:px-4"
          : activeTab === "proformas"
            ? "mx-3 mt-2 rounded-2xl border border-violet-500/20 bg-blue-500/[0.09] px-3 pt-3 dark:bg-[hsl(var(--factory-hue)_43%_15%)] sm:mx-4 sm:px-4"
            : pendingSelected
              ? "mx-3 mt-2 rounded-2xl border border-blue-500/20 bg-blue-500/[0.08] px-3 pt-3 dark:bg-[hsl(var(--factory-hue)_76%_18%)] sm:mx-4 sm:px-4"
              : "px-4 pt-3"
      }
    >
      <div className="[&>header]:mb-0 [&>header]:border-b-0 [&>header]:pb-3">
        <PageHeader
          title={t("factory-setup.invoicing")}
          subtitle={t("factory-setup.manageProformasInvoicesAnd")}
          icon={
            activeTab === "invoices" ? (
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/15">
                <FileText className="h-6 w-6" />
              </span>
            ) : activeTab === "proformas" ? (
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500 text-white shadow-lg shadow-violet-500/20">
                <FileText className="h-6 w-6" />
              </span>
            ) : pendingSelected ? (
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500 text-white shadow-lg shadow-blue-500/20">
                <Truck className="h-6 w-6" />
              </span>
            ) : (
              <FileText className="h-5 w-5" />
            )
          }
          showBackButton={false}
        />
      </div>
    </div>
  );
}

interface WorkspaceProps {
  activeTab: InvoicingTab;
  restricted: boolean;
  showProformas: boolean;
  showInvoices: boolean;
  pendingSelected: boolean;
  scanSelected: boolean;
  showPriority: boolean;
}

function InvoiceWorkspace({
  activeTab,
  restricted,
  showProformas,
  showInvoices,
  pendingSelected,
  scanSelected,
  showPriority,
}: WorkspaceProps) {
  return (
    <div className="flex-1 overflow-auto min-h-0">
      {restricted && <RestrictedTabsState />}
      {activeTab === "proformas" && showProformas && <FactoryProformas />}
      {activeTab === "invoices" && showInvoices && <FactoryInvoices />}
      {pendingSelected && <FactoryPendingLoadings />}
      {scanSelected && <FactoryContainerLoadingScan embedded />}
      {activeTab === "priority" && showPriority && <FactoryPriorityScan />}
    </div>
  );
}

function FactorySectionsSection({
  tabs,
  loadingSelected,
  activeTab,
  setActiveTab,
}: {
  tabs: TabDef[];
  loadingSelected: boolean;
  activeTab: InvoicingTab;
  setActiveTab: (nextValue: InvoicingTab) => void;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <TabsList className="px-4 pb-2" aria-label={t("factory-setup.factorySections")}>
      {tabs.map((tab) => {
        const isActive = tab.key === "loadings" ? loadingSelected : activeTab === tab.key;
        return (
          <PillTabButton
            key={tab.key}
            selected={isActive}
            data-testid={`tab-${tab.key}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </PillTabButton>
        );
      })}
    </TabsList>
  );
}
