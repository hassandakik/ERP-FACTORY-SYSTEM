// Extracted from ./POSContainerTracking.tsx
import { Columns3, FilterX } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import { POSContainerTrackingFilterSelect, withAllOption } from "./POSContainerTrackingFilterSelect";
import { COLUMN_DEFS } from "./usePOSContainerTrackingState";
import { usePOSContainerTrackingState2 } from "./usePOSContainerTrackingState2";

const DOCS_FILTER_OPTIONS = [
  ["all", "All docs"],
  ["received", "Docs received"],
  ["missing", "Docs not received"],
  ["sent", "Docs sent"],
  ["ready-not-sent", "Received, not sent"],
] as const;

export function POSContainerTrackingContent({
  agentFilter,
  agentOptions,
  clearFilters,
  docsFilter,
  hasActiveFilters,
  isColumnVisible,
  search,
  setAgentFilter,
  setDocsFilter,
  setSearch,
  setStatusFilter,
  setSupplierFilter,
  setTransporterFilter,
  statusFilter,
  statusOptions,
  supplierFilter,
  supplierOptions,
  toggleColumn,
  transporterFilter,
  transporterOptions,
}: Pick<
  ReturnType<typeof usePOSContainerTrackingState2>,
  | "agentFilter"
  | "agentOptions"
  | "clearFilters"
  | "docsFilter"
  | "hasActiveFilters"
  | "isColumnVisible"
  | "search"
  | "setAgentFilter"
  | "setDocsFilter"
  | "setSearch"
  | "setStatusFilter"
  | "setSupplierFilter"
  | "setTransporterFilter"
  | "statusFilter"
  | "statusOptions"
  | "supplierFilter"
  | "supplierOptions"
  | "toggleColumn"
  | "transporterFilter"
  | "transporterOptions"
>) {
  return (
    <div className="pos-container-filters shrink-0">
      <div className="flex items-center gap-2">
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder="Search container, supplier, truck, location, agent, transporter..."
          wrapperClassName="min-w-0 flex-1"
          className="h-9"
          data-testid="input-pos-container-search"
        />

        {hasActiveFilters ? (
          <Button variant="ghost" size="sm" className="h-9 shrink-0 gap-2" onClick={clearFilters}>
            <FilterX className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Clear</span>
          </Button>
        ) : null}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <POSContainerTrackingFilterSelect
          label="Supplier"
          testId="select-pos-container-supplier"
          value={supplierFilter}
          onChange={setSupplierFilter}
          options={withAllOption("All suppliers", supplierOptions)}
        />
        <POSContainerTrackingFilterSelect
          label="Status"
          testId="select-pos-container-status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={withAllOption("All statuses", statusOptions)}
        />
        <POSContainerTrackingFilterSelect
          label="Docs"
          testId="select-pos-container-docs"
          value={docsFilter}
          onChange={setDocsFilter}
          options={DOCS_FILTER_OPTIONS}
        />
        <POSContainerTrackingFilterSelect
          label="Transporter"
          testId="select-pos-container-transporter"
          value={transporterFilter}
          onChange={setTransporterFilter}
          options={withAllOption("All transporters", transporterOptions)}
        />
        <POSContainerTrackingFilterSelect
          label="Agent"
          testId="select-pos-container-agent"
          value={agentFilter}
          onChange={setAgentFilter}
          options={withAllOption("All agents", agentOptions)}
        />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-9 w-full gap-2" data-testid="button-pos-container-columns">
              <Columns3 className="h-4 w-4" aria-hidden="true" />
              Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {COLUMN_DEFS.map((column) => (
              <DropdownMenuCheckboxItem
                key={column.key}
                checked={isColumnVisible(column.key)}
                disabled={column.key === "container"}
                onCheckedChange={() => toggleColumn(column.key)}
                onSelect={(event) => event.preventDefault()}
              >
                {column.label}
                {column.key === "container" ? " (fixed)" : ""}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
