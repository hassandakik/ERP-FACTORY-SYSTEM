import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
import type { AgentDutySummary } from "./types";
import { ViewUsd, ViewUsdText } from "@/components/ViewUsd";
import { fmtD } from "./helpers";
import { Building2 } from "lucide-react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

/** A projection only: do not mount AgentCard's mutations or prepaid repair effects for viewers. */
export function AgentCardReadOnly({ agent }: { agent: AgentDutySummary }) {
  const pending = [...agent.partialRows, ...agent.openRows];
  const rows = [
    ...pending,
    ...agent.activePreviewRows.map((r) => ({
      ...r,
      offloadDate: null,
      clearedAmount: 0,
      remainingAmount: r.dutyFee,
      allocationStatus: "In Transit",
    })),
  ];
  const menus = useAgentRowMenus(rows, agent);
  return (
    <section
      className="overflow-hidden rounded-2xl border border-violet-200/70 bg-card shadow-sm dark:border-violet-500/25"
      data-testid={`agent-view-only-${agent.agentName}`}
    >
      <div className="grid min-h-16 grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center gap-2 border-b border-violet-300/20 bg-blue-950 px-3 py-3 text-white sm:px-5">
        <div className="flex justify-start">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-300/25 bg-violet-500/25 text-violet-200">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <h3
          className="min-w-0 truncate text-center text-base font-extrabold uppercase tracking-wider sm:text-lg"
          title={agent.agentName}
        >
          {agent.agentName}
        </h3>
        <span className="justify-self-end rounded-lg border border-violet-300/30 bg-white/10 px-2 py-1 text-[10px] font-semibold sm:text-xs">
          View Only
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 border-b border-violet-200/50 bg-violet-50/40 p-3 text-sm dark:border-violet-500/15 dark:bg-slate-950/70 sm:grid-cols-4 [&>div]:rounded-xl [&>div]:border [&>div]:border-border/70 [&>div]:bg-background/90 [&>div]:p-3 dark:[&>div]:bg-violet-500/10">
        <div>
          <p className="text-xs text-muted-foreground">Ledger balance</p>
          <strong>{agent.ledgerBalance === null ? "—" : <ViewUsd value={agent.ledgerBalance} />}</strong>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Container duty</p>
          <ViewUsdText as="strong" value={agent.containerDutyTotal} />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Cleared</p>
          <ViewUsdText as="strong" value={agent.clearedByPayments} />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Open balance</p>
          <strong>{agent.openBalance === null ? "—" : <ViewUsd value={agent.openBalance} />}</strong>
        </div>
      </div>
      <div className="mx-3 mb-3 overflow-x-auto rounded-xl border border-border/70 dark:border-violet-500/20">
        <StockReportColumnControls menus={menus} allSurfaces note={AGENT_FILTER_NOTE} />
        <MobileCardsTable className="w-full text-xs text-start">
          <thead className="bg-muted text-foreground dark:bg-violet-950/60 dark:text-violet-100">
            <tr>
              <th className="p-2">Container</th>
              <th className="p-2">Supplier</th>
              <th className="p-2">Offload date</th>
              <th className="p-2">Transporter</th>
              <th className="p-2 text-end">Duty</th>
              <th className="p-2 text-end">Remaining</th>
            </tr>
          </thead>
          <tbody>
            {menus.filteredRows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2 font-mono">{r.containerNumber}</td>
                <td className="p-2">{r.supplierCode || r.supplierName || "—"}</td>
                <td className="p-2">{fmtD(r.offloadDate)}</td>
                <td className="p-2">{r.transporter || "—"}</td>
                <ViewUsdText as="td" className="p-2 text-end" value={r.dutyFee} />
                <ViewUsdText as="td" className="p-2 text-end" value={r.remainingAmount} />
              </tr>
            ))}
            <AgentRowsEmptyRow show={menus.filteredRows.length === 0} filtered={menus.active} />
          </tbody>
        </MobileCardsTable>
      </div>
    </section>
  );
}

const AGENT_FILTER_NOTE = "Display filters only; ledger balances and allocated amounts are unchanged.";

function AgentRowsEmptyRow({ show, filtered }: { show: boolean; filtered: boolean }) {
  if (!show) return null;
  return (
    <tr>
      <td className="p-3 text-center text-muted-foreground" colSpan={6}>
        {filtered ? "No matching containers" : "No open containers"}
      </td>
    </tr>
  );
}

type AgentRow = {
  containerNumber: string;
  supplierCode: string | null;
  supplierName: string | null;
  offloadDate: string | null;
  transporter: string | null;
};

function useAgentRowMenus<Row extends AgentRow>(rows: Row[], agent: AgentDutySummary) {
  return useStockReportColumnMenus(
    rows,
    [
      { id: "container", label: "Container", kind: "text", value: (row) => row.containerNumber },
      { id: "supplier", label: "Supplier", kind: "text", value: (row) => row.supplierCode || row.supplierName },
      { id: "offloadDate", label: "Offload date", kind: "date", value: (row) => row.offloadDate },
      { id: "transporter", label: "Transporter", kind: "text", value: (row) => row.transporter },
    ],
    JSON.stringify([agent.agentName, agent.ledgerAccountId]),
    "agent-read-only"
  );
}
