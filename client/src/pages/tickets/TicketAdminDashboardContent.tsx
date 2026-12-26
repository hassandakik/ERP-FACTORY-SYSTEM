import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./TicketAdminDashboard.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { initial } from "./TicketAdminDashboardHelpers";
import { useTicketAdminDashboardState } from "./useTicketAdminDashboardState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog, ticketsText } from "@/i18n/catalog/tickets";

/** One labelled choice whose first option clears the filter. */
function TicketSelectFilter({
  label,
  allLabel,
  value,
  onChange,
  options,
}: {
  label: string;
  allLabel: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="space-y-1 text-sm">
      {label}
      <Select value={value || "__all__"} onValueChange={(v) => onChange(v === "__all__" ? "" : v)}>
        <SelectTrigger className="h-10 w-full px-2" aria-label={label}>
          <SelectValue placeholder={allLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__all__">{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

const statusOptions = () =>
  (["open", "seen", "working", "finalized", "reopened"] as const).map((value) => ({
    value,
    label: ticketsText(`tickets.statusOption.${value}`),
  }));

const priorityOptions = () =>
  (["low", "normal", "high", "urgent"] as const).map((value) => ({
    value,
    label: ticketsText(`tickets.priorityOption.${value}`),
  }));

export function TicketAdminDashboardContent({
  employees,
  filters,
  set,
  setApplied,
  setFilters,
  submit,
}: Pick<
  ReturnType<typeof useTicketAdminDashboardState>,
  "employees" | "filters" | "set" | "setApplied" | "setFilters" | "submit"
>) {
  const { t } = useModuleTranslation(ticketsCatalog);

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
      <MobileFilters
        label={t("tickets.ticketAdminDashboardContent.ticketFilters")}
        activeCount={
          Object.entries(filters).filter(([key, value]) => value !== initial[key as keyof typeof initial]).length
        }
        onClear={() => {
          setFilters(initial);
          setApplied(initial);
        }}
        onApply={() => setApplied({ ...filters })}
        data-testid="ticket-admin-filters"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <BrowseRangeNavigation
            from={filters.from}
            to={filters.to}
            onChange={(from, to) => setFilters((prev) => ({ ...prev, from, to }))}
            scopeKey="ticket-admin"
            className="sm:col-span-2"
          >
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                {t("tickets.ticketAdminDashboardContent.createdFromUtc")}
                <Input type="date" value={filters.from} onChange={(e) => set("from", e.target.value)} />
              </label>
              <label className="space-y-1 text-sm">
                {t("tickets.ticketAdminDashboardContent.createdThroughUtc")}
                <Input type="date" value={filters.to} onChange={(e) => set("to", e.target.value)} />
              </label>
            </div>
          </BrowseRangeNavigation>
          <TicketSelectFilter
            label={t("tickets.ticketAdminDashboardContent.status")}
            allLabel={t("tickets.ticketAdminDashboardContent.allStatuses")}
            value={filters.status}
            onChange={(value) => set("status", value)}
            options={statusOptions()}
          />
          <TicketSelectFilter
            label={t("tickets.ticketAdminDashboardContent.priority")}
            allLabel={t("tickets.ticketAdminDashboardContent.allPriorities")}
            value={filters.priority}
            onChange={(value) => set("priority", value)}
            options={priorityOptions()}
          />
          <TicketSelectFilter
            label={t("tickets.ticketAdminDashboardContent.source")}
            allLabel={t("tickets.ticketAdminDashboardContent.erpFactory")}
            value={filters.sourceMode}
            onChange={(value) => set("sourceMode", value)}
            options={[
              { value: "erp", label: "ERP" },
              { value: "factory", label: t("tickets.ticketAdminDashboardContent.factory") },
            ]}
          />
          <label className="space-y-1 text-sm">
            {t("tickets.ticketAdminDashboardContent.issueCategory")}
            <Input
              maxLength={80}
              value={filters.category}
              onChange={(e) => set("category", e.target.value)}
              placeholder={t("tickets.ticketAdminDashboardContent.exactCategory")}
            />
          </label>
          <TicketSelectFilter
            label={t("tickets.ticketAdminDashboardContent.assignedEmployee")}
            allLabel={t("tickets.ticketAdminDashboardContent.allEmployees")}
            value={filters.assignedTo}
            onChange={(value) => set("assignedTo", value)}
            options={(employees.data?.users ?? []).map((user) => ({ value: String(user.id), label: user.username }))}
          />
        </div>
      </MobileFilters>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setFilters(initial);
            setApplied(initial);
          }}
        >
          {t("tickets.ticketAdminDashboardContent.clear")}
        </Button>
        <Button type="submit">{t("tickets.ticketAdminDashboardContent.applyFilters")}</Button>
      </div>
    </form>
  );
}
