import type { ReactNode } from "react";
// Extracted from ./GITContainers.tsx
import { Button } from "@/components/ui/button";
import { ChevronDown, Filter } from "lucide-react";
import { cn } from "@/lib/utils";
import { PhoneMoreActions } from "@/components/ui/phone-filter-row";
import { SearchField } from "@/components/ui/search-field";
import { ContainerBulkActions } from "./ContainerBulkActions";
import { GITContainersPopoverSection } from "./GITContainersSection";
import type { useGITContainersState } from "./useGITContainersState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

type GITContainersState = ReturnType<typeof useGITContainersState>;

/** Search + Filters toggle + column/bulk actions row of the Containers OTW page. */
export function GITContainersToolbar({
  state,
  gitFilterCount,
  sendToWhatsApp,
  children,
}: {
  state: Pick<
    GITContainersState,
    | "colVis"
    | "fileInputRef"
    | "isPhoneLayout"
    | "isProperties"
    | "otwHiddenCount"
    | "restrictedToCurrentCompany"
    | "search"
    | "setSearch"
    | "setShowFilters"
    | "showFilters"
    | "toggleOtwCol"
    | "waSending"
  >;
  gitFilterCount: number;
  sendToWhatsApp: () => Promise<void>;
  /** The export menu, shown before the bulk actions. */
  children?: ReactNode;
}) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const {
    colVis,
    fileInputRef,
    isPhoneLayout,
    isProperties,
    otwHiddenCount,
    restrictedToCurrentCompany,
    search,
    setSearch,
    setShowFilters,
    showFilters,
    toggleOtwCol,
    waSending,
  } = state;

  return (
    <div className="flex shrink-0 items-center gap-2 flex-wrap max-sm:grid max-sm:grid-cols-2">
      <SearchField
        value={search}
        onValueChange={setSearch}
        placeholder={t("git-containers.searchContainer")}
        wrapperClassName="flex-1 min-w-48 max-sm:col-span-2 max-sm:min-w-0"
        className="bg-card"
        data-testid="input-otw-search"
      />
      <FiltersButton {...{ showFilters, setShowFilters, isPhoneLayout, gitFilterCount }} />

      <PhoneMoreActions>
        <GITContainersPopoverSection colVis={colVis} otwHiddenCount={otwHiddenCount} toggleOtwCol={toggleOtwCol} />

        <div className="empty:hidden max-sm:col-span-2 max-sm:*:w-full">{children}</div>

        <ContainerBulkActions
          allowPrivilegedActions={!restrictedToCurrentCompany && !isProperties}
          className="max-sm:col-span-2 max-sm:*:flex-1"
          waSending={waSending}
          onImportClick={() => fileInputRef.current?.click()}
          onSendWhatsApp={voidAsync(sendToWhatsApp)}
          onPrint={() => window.print()}
        />
      </PhoneMoreActions>
    </div>
  );
}

function FiltersActiveCountSection({ gitFilterCount }: { gitFilterCount: number }) {
  return (
    <span
      className="ms-1 rounded-full bg-primary px-1.5 py-0.5 text-xs leading-none text-primary-foreground"
      data-testid="otw-filters-active-count"
    >
      {gitFilterCount}
    </span>
  );
}

function FiltersButton({
  showFilters,
  setShowFilters,
  isPhoneLayout,
  gitFilterCount,
}: Pick<ReturnType<typeof useGITContainersState>, "showFilters" | "setShowFilters" | "isPhoneLayout"> & {
  gitFilterCount: number;
}) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <Button
      variant={showFilters ? "default" : "outline"}
      aria-expanded={showFilters}
      aria-controls="otw-filter-panel"
      onClick={() => setShowFilters((v) => !v)}
      data-testid="button-otw-filters"
    >
      <Filter className="h-4 w-4 me-1" />
      {t("git-containers.filters")}
      {gitFilterCount > 0 && <FiltersActiveCountSection gitFilterCount={gitFilterCount} />}
      {!isPhoneLayout && (
        <ChevronDown className={cn("h-3.5 w-3.5 ms-1 transition-transform", showFilters && "rotate-180")} />
      )}
    </Button>
  );
}
