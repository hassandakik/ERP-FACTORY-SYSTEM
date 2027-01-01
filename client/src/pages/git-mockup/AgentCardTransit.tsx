import { ViewUsd } from "@/components/ViewUsd";
import { useState, type ReactNode } from "react";
import { ChevronUp, ChevronDown, ArrowUp, Filter, Truck } from "lucide-react";
import { fmtD } from "./helpers";
import type { ApiPreviewRow } from "./types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";
import { DataTable } from "@/components/ui/data-table";

interface AgentCardTransitProps {
  agentName: string;
  remainingTransitRows: ApiPreviewRow[];
  prepaidTransitRows: ApiPreviewRow[];
  effectivePrepaidIds: number[];
  setAllPrepaidMutate: (ids: number[]) => void;
  prepaidBudget: number;
  designatedPrepaidSum: number;
  transitTransporterFilter: string | null;
  setTransitTransporterFilter: (v: string | null) => void;
}

/** The agent's in-transit containers. */
function AgentTransitTable({
  rows,
  emptyMessage,
  renderDesignate,
}: {
  rows: ApiPreviewRow[];
  emptyMessage: string;
  /** The button that marks a container as prepaid, where the budget still allows it. */
  renderDesignate: (row: ApiPreviewRow) => ReactNode;
}) {
  const { t: mt } = useModuleTranslation(gitMockupCatalog);
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      emptyMessage={emptyMessage}
      wrapperClassName="mx-3 mb-3 w-auto rounded-xl border border-border/70"
      cardsClassName="mx-3 mb-3"
      className="text-xs whitespace-nowrap"
      rowProps={() => ({ className: "bg-brand-soft/30 text-muted-foreground" })}
      columns={[
        {
          id: "container",
          header: mt("git-mockup.colContainer"),
          align: "center",
          className: "font-mono",
          cell: (r) => r.containerNumber,
        },
        {
          id: "supplier",
          header: mt("git-mockup.supplier2"),
          align: "center",
          cell: (r) => r.supplierCode ?? r.supplierName ?? "—",
        },
        {
          id: "plate",
          header: mt("git-mockup.colPlate"),
          align: "center",
          className: "font-mono",
          cell: (r) => r.numberPlate?.trim() || "—",
        },
        {
          id: "borderDate",
          header: mt("git-mockup.colBorderDate"),
          align: "center",
          cell: (r) => fmtD(r.borderDate),
        },
        {
          id: "transporter",
          header: mt("git-mockup.transporter2"),
          align: "center",
          cell: (r) => r.transporter ?? "—",
        },
        { id: "location", header: mt("git-mockup.location"), align: "center", cell: (r) => r.location ?? "—" },
        {
          id: "duty",
          header: mt("git-mockup.colDuty"),
          align: "end",
          cell: (r) => <ViewUsd value={r.dutyFee} precision={0} />,
        },
        {
          id: "designate",
          header: "",
          label: mt("git-mockup.actions"),
          align: "center",
          phone: "actions",
          cell: renderDesignate,
        },
      ]}
    />
  );
}

export function AgentCardTransit(props: AgentCardTransitProps) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(gitMockupCatalog);
  const {
    agentName,
    remainingTransitRows,
    prepaidTransitRows,
    effectivePrepaidIds,
    setAllPrepaidMutate,
    prepaidBudget,
    designatedPrepaidSum,
    transitTransporterFilter,
    setTransitTransporterFilter,
  } = props;

  const [showActive, setShowActive] = useState(true);

  if (remainingTransitRows.length === 0 && prepaidTransitRows.length === 0) return null;

  const transitTransporters = [...new Set(remainingTransitRows.map((r) => r.transporter).filter(Boolean))] as string[];
  const filteredTransitRows = (
    transitTransporterFilter
      ? remainingTransitRows.filter((r) => r.transporter === transitTransporterFilter)
      : remainingTransitRows
  )
    .slice()
    .sort((a, b) => (a.transporter ?? "").localeCompare(b.transporter ?? ""));

  return (
    <>
      <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-brand-soft-border bg-brand-soft  ">
        <button
          onClick={() => setShowActive((v) => !v)}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-start gap-2 px-3 py-2 text-start text-xs transition-colors hover:text-brand-soft-foreground"
          data-testid={`button-toggle-active-${agentName}`}
        >
          <Truck className="h-4 w-4 shrink-0 text-brand-soft-foreground" aria-hidden="true" />
          <span className="font-semibold tracking-wide text-foreground text-[11px] sm:text-xs">
            {mtNode("git-mockup.inTransitContainers", { count: remainingTransitRows.length })}
            {prepaidTransitRows.length > 0 && (
              <span className="ms-1 text-success-soft-foreground">
                {mtNode("git-mockup.prepaid2", { count: prepaidTransitRows.length })}
              </span>
            )}{" "}
            · <ViewUsd value={remainingTransitRows.reduce((s, r) => s + r.dutyFee, 0)} precision={0} />{" "}
            {mt("git-mockup.upcomingDuty2")}
          </span>
          {showActive ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </button>
        {transitTransporters.length > 1 && (
          <StopRowActivation className="flex items-center gap-1 pe-2">
            <Filter className="h-3 w-3 text-muted-foreground shrink-0" />
            <Select
              value={transitTransporterFilter || "__all__"}
              onValueChange={(v) => setTransitTransporterFilter(v === "__all__" ? null : v)}
            >
              <SelectTrigger
                className="h-8 max-w-40 rounded-lg border-brand-soft-border px-2 text-[11px] focus:ring-2 focus:ring-brand"
                data-testid={`select-transit-transporter-${agentName}`}
                aria-label={mt("git-mockup.filterByTransporter")}
              >
                <SelectValue placeholder={mt("git-mockup.allTransporters")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{mt("git-mockup.allTransporters")}</SelectItem>
                {transitTransporters.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </StopRowActivation>
        )}
      </div>

      {showActive && (
        <AgentTransitTable
          rows={filteredTransitRows}
          emptyMessage={
            transitTransporterFilter
              ? mt("git-mockup.noContainersForSelected")
              : mt("git-mockup.allInTransitContainers")
          }
          renderDesignate={(r) => {
            const canDesignate =
              !r.trackingOnly &&
              prepaidBudget > 0 &&
              designatedPrepaidSum + Number(r.dutyFee ?? 0) - 0.01 <= prepaidBudget;
            if (!canDesignate) return "";
            return (
              <button
                onClick={() => {
                  const next = effectivePrepaidIds.includes(r.id)
                    ? effectivePrepaidIds
                    : [...effectivePrepaidIds, r.id];
                  setAllPrepaidMutate(next);
                }}
                title={mt("git-mockup.designateAsPrepaid")}
                data-testid={`button-designate-prepaid-${r.id}`}
                className="text-muted-foreground hover:text-success-soft-foreground transition-colors"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
            );
          }}
        />
      )}
    </>
  );
}
