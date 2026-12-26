import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import { ViewUsd } from "@/components/ViewUsd";
import { useState } from "react";
import { ChevronUp, ChevronDown, ArrowUp, Filter, Truck } from "lucide-react";
import { fmtD } from "./helpers";
import type { ApiPreviewRow } from "./types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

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

/** Column headings of the agent's in-transit containers. */
function AgentTransitTableHead() {
  const { t: mt } = useModuleTranslation(gitMockupCatalog);
  return (
    <thead>
      <tr className="border-b border-violet-500/20 bg-muted text-foreground dark:bg-violet-950/60 dark:text-violet-100">
        {[
          mt("git-mockup.colContainer"),
          mt("git-mockup.supplier2"),
          mt("git-mockup.colPlate"),
          mt("git-mockup.colBorderDate"),
          mt("git-mockup.transporter2"),
          mt("git-mockup.location"),
          mt("git-mockup.colDuty"),
          "",
        ].map((h) => (
          <th
            key={h}
            className="px-2.5 py-2.5 text-center text-[10px] font-bold uppercase tracking-wide sm:text-[11px]"
          >
            {h || <span className="sr-only">{mt("git-mockup.actions")}</span>}
          </th>
        ))}
      </tr>
    </thead>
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
  const { tableProps } = useMobileCardTable();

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
      <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-blue-100 dark:border-violet-500/35 dark:bg-blue-950/80  ">
        <button
          onClick={() => setShowActive((v) => !v)}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-start gap-2 px-3 py-2 text-start text-xs transition-colors hover:text-violet-700 dark:hover:text-violet-200"
          data-testid={`button-toggle-active-${agentName}`}
        >
          <Truck className="h-4 w-4 shrink-0 text-violet-700 dark:text-violet-300" aria-hidden="true" />
          <span className="font-semibold tracking-wide text-foreground dark:text-violet-100 text-[11px] sm:text-xs">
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
                className="h-8 max-w-40 rounded-lg border-violet-300 px-2 text-[11px] focus:ring-2 focus:ring-violet-400 dark:border-violet-500/40"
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
        <div className="mx-3 mb-3 overflow-x-auto rounded-xl border border-border/70 dark:border-violet-500/20">
          <table className="w-full text-xs whitespace-nowrap border-collapse" {...tableProps}>
            <AgentTransitTableHead />
            <tbody>
              {filteredTransitRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-3 px-3 text-center text-muted-foreground italic text-xs">
                    {transitTransporterFilter
                      ? mt("git-mockup.noContainersForSelected")
                      : mt("git-mockup.allInTransitContainers")}
                  </td>
                </tr>
              ) : (
                filteredTransitRows.map((r) => {
                  const canDesignate =
                    !r.trackingOnly &&
                    prepaidBudget > 0 &&
                    designatedPrepaidSum + Number(r.dutyFee ?? 0) - 0.01 <= prepaidBudget;
                  return (
                    <tr key={r.id} className="border-b bg-sky-50/30 dark:bg-sky-950/10 text-muted-foreground">
                      <td className="py-0.5 px-2 font-mono text-center">{r.containerNumber}</td>
                      <td className="py-0.5 px-2 text-center">{r.supplierCode ?? r.supplierName ?? "—"}</td>
                      <td className="py-0.5 px-2 font-mono text-center">{r.numberPlate?.trim() || "—"}</td>
                      <td className="py-0.5 px-2 text-center">{fmtD(r.borderDate)}</td>
                      <td className="py-0.5 px-2 text-center">{r.transporter ?? "—"}</td>
                      <td className="py-0.5 px-2 text-center">{r.location ?? "—"}</td>
                      <td className="py-0.5 px-2 text-end">
                        <ViewUsd value={r.dutyFee} precision={0} />
                      </td>
                      <td className="py-0.5 px-1 text-center">
                        {canDesignate && (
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
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
