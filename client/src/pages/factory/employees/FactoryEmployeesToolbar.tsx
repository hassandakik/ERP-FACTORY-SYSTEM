// Extracted from ./FactoryEmployees.tsx
import { PeopleFilterButton, PeopleRosterToolbar } from "@/pages/factory/people/PeopleRoster";
import { type Employee } from "./useFactoryEmployeesState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

export function FactoryEmployeesToolbar({
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  runExport,
  filtered,
  exportBusy,
  canCreateEmployee,
  openCreate,
  filtersOpen,
  setFiltersOpen,
  activeFilterCount,
  clearFilters,
}: {
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  statusFilter: string;
  setStatusFilter: Dispatch<SetStateAction<string>>;
  runExport: (format: "excel" | "pdf") => Promise<void>;
  filtered: Employee[];
  exportBusy: boolean;
  canCreateEmployee: boolean;
  openCreate: () => void;
  filtersOpen: boolean;
  setFiltersOpen: Dispatch<SetStateAction<boolean>>;
  activeFilterCount: 0 | 1;
  clearFilters: () => void;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <PeopleRosterToolbar
      searchPlaceholder={t("factory-staff.searchByNameOr")}
      search={search}
      onSearchChange={setSearch}
      status={statusFilter}
      onStatusChange={setStatusFilter}
      exportOptions={[
        {
          id: "excel",
          label: t("factory-staff.excel"),
          kind: "excel",
          onSelect: () => runExport("excel"),
          disabled: !filtered.length,
          testId: "button-export-employees-excel",
        },
        {
          id: "pdf",
          label: "PDF",
          kind: "pdf",
          onSelect: () => runExport("pdf"),
          disabled: !filtered.length,
          testId: "button-export-employees-pdf",
        },
      ]}
      exportBusy={exportBusy}
      addLabel={factoryStaffText("factory-staff.addEmployee")}
      onAdd={canCreateEmployee ? openCreate : undefined}
      searchTestId="input-employee-search"
      statusTestId="select-employee-status"
      addTestId="button-create-employee"
    >
      <PeopleFilterButton
        open={filtersOpen}
        onToggle={() => setFiltersOpen((open) => !open)}
        activeCount={activeFilterCount}
        onClear={clearFilters}
      />
    </PeopleRosterToolbar>
  );
}
