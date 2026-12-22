import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./TicketAdminDashboard.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { initial } from "./TicketAdminDashboardHelpers";
import { useTicketAdminDashboardState } from "./useTicketAdminDashboardState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog } from "@/i18n/catalog/tickets";

type DashboardState = ReturnType<typeof useTicketAdminDashboardState>;

function AssignedEmployeeFilter({
  employees,
  value,
  onChange,
}: {
  employees: DashboardState["employees"];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useModuleTranslation(ticketsCatalog);
  return (
    <label className="space-y-1 text-sm">
      {t("tickets.ticketAdminDashboardContent.assignedEmployee")}
      <Select value={value || "__all__"} onValueChange={(v) => onChange(v === "__all__" ? "" : v)}>
        <SelectTrigger
          className="h-10 w-full px-2"
          aria-label={t("tickets.ticketAdminDashboardContent.assignedEmployee")}
        >
          <SelectValue placeholder={t("tickets.ticketAdminDashboardContent.allEmployees")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__all__">{t("tickets.ticketAdminDashboardContent.allEmployees")}</SelectItem>
          {employees.data?.users.map((user) => (
            <SelectItem key={user.id} value={String(user.id)}>
              {user.username}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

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
          <label className="space-y-1 text-sm">
            {t("tickets.ticketAdminDashboardContent.status")}
            <Select value={filters.status || "__all__"} onValueChange={(v) => set("status", v === "__all__" ? "" : v)}>
              <SelectTrigger className="h-10 w-full px-2" aria-label={t("tickets.ticketAdminDashboardContent.status")}>
                <SelectValue placeholder={t("tickets.ticketAdminDashboardContent.allStatuses")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{t("tickets.ticketAdminDashboardContent.allStatuses")}</SelectItem>
                {["open", "seen", "working", "finalized", "reopened"].map((x) => (
                  <SelectItem key={x} value={x}>
                    {x}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1 text-sm">
            {t("tickets.ticketAdminDashboardContent.priority")}
            <Select
              value={filters.priority || "__all__"}
              onValueChange={(v) => set("priority", v === "__all__" ? "" : v)}
            >
              <SelectTrigger
                className="h-10 w-full px-2"
                aria-label={t("tickets.ticketAdminDashboardContent.priority")}
              >
                <SelectValue placeholder={t("tickets.ticketAdminDashboardContent.allPriorities")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{t("tickets.ticketAdminDashboardContent.allPriorities")}</SelectItem>
                {["low", "normal", "high", "urgent"].map((x) => (
                  <SelectItem key={x} value={x}>
                    {x}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1 text-sm">
            {t("tickets.ticketAdminDashboardContent.source")}
            <Select
              value={filters.sourceMode || "__all__"}
              onValueChange={(v) => set("sourceMode", v === "__all__" ? "" : v)}
            >
              <SelectTrigger className="h-10 w-full px-2" aria-label={t("tickets.ticketAdminDashboardContent.source")}>
                <SelectValue placeholder={t("tickets.ticketAdminDashboardContent.erpFactory")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{t("tickets.ticketAdminDashboardContent.erpFactory")}</SelectItem>
                <SelectItem value="erp">ERP</SelectItem>
                <SelectItem value="factory">{t("tickets.ticketAdminDashboardContent.factory")}</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1 text-sm">
            {t("tickets.ticketAdminDashboardContent.issueCategory")}
            <Input
              maxLength={80}
              value={filters.category}
              onChange={(e) => set("category", e.target.value)}
              placeholder={t("tickets.ticketAdminDashboardContent.exactCategory")}
            />
          </label>
          <AssignedEmployeeFilter
            employees={employees}
            value={filters.assignedTo}
            onChange={(value) => set("assignedTo", value)}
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
