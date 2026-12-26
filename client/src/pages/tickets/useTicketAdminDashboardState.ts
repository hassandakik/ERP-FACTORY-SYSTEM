// Extracted from ./TicketAdminDashboard.tsx
import { useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { initial, queryString, type ReportFilters, type Report } from "./TicketAdminDashboardHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog, ticketsText } from "@/i18n/catalog/tickets";

export function useTicketAdminDashboardState() {
  const { t } = useModuleTranslation(ticketsCatalog);
  const { selectedCompany } = useCompany();
  const [filters, setFilters] = useState<ReportFilters>(initial);
  const [applied, setApplied] = useState<ReportFilters>(initial);
  const [exportError, setExportError] = useState("");
  const employees = useQuery({
    queryKey: ["ticket-dashboard-users", selectedCompany?.id],
    enabled: !!selectedCompany?.id,
    queryFn: async () => {
      const res = await fetch("/api/tickets/users", { credentials: "include", cache: "no-store" });
      if (!res.ok) throw new Error(ticketsText("tickets.unableToLoadEmployees2"));
      return res.json() as Promise<{ users: { id: string; username: string }[] }>;
    },
  });
  const qs = useMemo(() => queryString(applied), [applied]);
  const report = useQuery({
    queryKey: ["ticket-admin-dashboard", selectedCompany?.id, qs],
    enabled: !!selectedCompany?.id,
    queryFn: async () => {
      const r = await fetch("/api/tickets/dashboard" + (qs ? "?" + qs : ""), {
        credentials: "include",
        cache: "no-store",
      });
      if (r.status === 403) throw new Error(ticketsText("tickets.youDoNotHave2"));
      if (!r.ok) throw new Error(ticketsText("tickets.unableToLoadThe"));
      return r.json() as Promise<Report>;
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setApplied({ ...filters });
  };
  const set = (key: keyof ReportFilters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));
  const download = async () => {
    setExportError("");
    try {
      const r = await fetch("/api/tickets/export" + (qs ? "?" + qs : ""), {
        credentials: "include",
        cache: "no-store",
      });
      if (!r.ok) {
        const response = await r.json().catch(() => ({ message: t("tickets.unableToExportTickets") }));
        throw new Error(response.message || ticketsText("tickets.unableToExportTickets"));
      }
      downloadBlob(await r.blob(), exportFileName("ticket report", "csv", { from: applied.from, to: applied.to }));
    } catch (e) {
      setExportError(e instanceof Error ? e.message : t("tickets.exportFailed"));
    }
  };
  const s = report.data?.summary;
  const cards = [
    [ticketsText("tickets.cardAll"), s?.total],
    [ticketsText("tickets.open"), s?.open],
    [ticketsText("tickets.seen"), s?.seen],
    [ticketsText("tickets.cardWorking"), s?.working],
    [ticketsText("tickets.reopened"), s?.reopened],
    [ticketsText("tickets.finalized"), s?.finalized],
    [ticketsText("tickets.cardOverdue"), s?.overdue],
    [ticketsText("tickets.cardUrgent"), s?.urgent],
  ];
  return { filters, setFilters, setApplied, exportError, employees, report, submit, set, download, s, cards };
}
