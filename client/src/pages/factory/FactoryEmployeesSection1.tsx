// Extracted from ./FactoryEmployees.tsx
import { PeopleFilterButton, PeopleRosterToolbar } from "@/pages/factory/people/PeopleRoster";
import { type Employee } from "./useFactoryEmployeesState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function FactoryEmployeesSection1({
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
  return (
    <PeopleRosterToolbar
      searchPlaceholder="Search by name or code..."
      search={search}
      onSearchChange={setSearch}
      status={statusFilter}
      onStatusChange={setStatusFilter}
      exportOptions={[
        {
          id: "excel",
          label: "Excel",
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
      addLabel="Add Employee"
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
