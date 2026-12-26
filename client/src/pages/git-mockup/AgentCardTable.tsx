import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ChevronsUp, ArrowUp, ArrowDown, ArrowLeftRight, XIcon } from "lucide-react";
import { fmtD } from "./helpers";
import type { AgentCardTableProps } from "./AgentCardTableTypes";
import { useAgentCardTableState } from "./useAgentCardTableState";
import { AgentCardTableContent } from "./AgentCardTableContent";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

/** Shown when every container is reconciled. */
function AllReconciledRow() {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <tr>
      <td colSpan={12} className="py-3 px-3 text-center text-success-soft-foreground italic text-xs">
        {t("git-mockup.allContainersReconciledBy")}
      </td>
    </tr>
  );
}

export function AgentCardTable(props: AgentCardTableProps) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const {
    prepaidTransitRows,
    remainingTransitRows,
    setReplaceTarget,
    setReplaceAmountWarning,
    setReplaceConfirmDiff,
    setAllPrepaidMutate,
    effectivePrepaidIds,
    isReconciled,
    visibleOpenPartial,
    moveToTop,
    moveRow,
    hasBalance,
    ledgerBalance,
    openSum,
    hasAdjustments,
    adjustedBalance,
    isMismatch,
    allBudgetDesignated,
    clearedRows,
    openAndPartial,
    showCleared,
    tableProps,
    cols,
  } = useAgentCardTableState(props);

  return (
    <div className="mx-3 my-2 overflow-x-auto rounded-xl border border-border/70 shadow-sm dark:border-violet-500/20">
      <MobileCardsTable
        className="w-full border-collapse whitespace-nowrap text-xs [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:brightness-[0.97] dark:[&_tbody_tr:hover]:brightness-110"
        {...tableProps}
      >
        <thead>
          <tr className="border-b border-violet-500/20 bg-muted text-foreground dark:bg-violet-950/60 dark:text-violet-100">
            {cols.map((h) => (
              <th
                key={h}
                className="px-2.5 py-2.5 text-center text-[10px] font-bold uppercase tracking-wide sm:text-[11px]"
              >
                {h || <span className="sr-only">{t("git-mockup.actions")}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {prepaidTransitRows.map((r) => (
            <tr key={`prepaid-transit-${r.id}`} className="border-b bg-emerald-50/60 dark:bg-emerald-950/20">
              <td className="py-0.5 px-2 font-mono font-semibold text-center text-success-soft-foreground">
                {r.containerNumber}
              </td>
              <td className="py-0.5 px-2 text-center">{r.supplierCode ?? r.supplierName ?? "—"}</td>
              <td className="py-0.5 px-2 font-mono text-center">{r.numberPlate ?? "—"}</td>
              <td className="py-0.5 px-2 text-center text-muted-foreground italic text-[11px]">
                {t("git-mockup.inTransit")}
              </td>
              <td className="py-0.5 px-2 text-center">{fmtD(r.borderDate)}</td>
              <td className="py-0.5 px-2 text-center">{r.transporter ?? "—"}</td>
              <td className="py-0.5 px-2 text-center">{r.location ?? "—"}</td>
              <td className="py-0.5 px-2 text-end">{formatUsd(r.dutyFee, 0)}</td>
              <td className="py-0.5 px-2 text-center text-muted-foreground">—</td>
              <td className="py-0.5 px-2 text-end font-semibold">{formatUsd(r.dutyFee, 0)}</td>
              <td className="py-0.5 px-2 text-center">
                <Badge variant="success" className="text-[11px] no-default-active-elevate">
                  {t("git-mockup.prepaid")}
                </Badge>
              </td>
              <td className="py-0.5 px-1 text-center">
                <div className="flex items-center gap-0.5 justify-center">
                  {remainingTransitRows.length > 0 && (
                    <button
                      onClick={() => {
                        setReplaceTarget({ id: r.id, containerNumber: r.containerNumber, dutyFee: r.dutyFee });
                        setReplaceAmountWarning(null);
                        setReplaceConfirmDiff(false);
                      }}
                      title={t("git-mockup.replace")}
                      data-testid={`button-replace-prepaid-${r.id}`}
                      className="text-muted-foreground hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    onClick={() => setAllPrepaidMutate(effectivePrepaidIds.filter((id) => id !== r.id))}
                    title={t("git-mockup.removeFromPrepaid")}
                    data-testid={`button-unprepaid-transit-${r.id}`}
                    className="text-muted-foreground hover:text-destructive-soft-foreground transition-colors"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </div>
              </td>
            </tr>
          ))}

          {isReconciled ? (
            <AllReconciledRow />
          ) : visibleOpenPartial.length === 0 && prepaidTransitRows.length === 0 ? (
            <tr>
              <td colSpan={12} className="py-3 px-3 text-center text-muted-foreground italic text-xs">
                {t("git-mockup.noOpenContainersAccount")}
              </td>
            </tr>
          ) : visibleOpenPartial.length === 0 && prepaidTransitRows.length > 0 ? null : (
            visibleOpenPartial.map((r, rowIdx) => (
              <tr
                key={r.id}
                className={cn(
                  "border-b",
                  r.allocationStatus === "Partially Cleared" && "bg-amber-50/80 dark:bg-amber-950/20"
                )}
              >
                <td className="py-0.5 px-2 font-mono font-semibold text-center">{r.containerNumber}</td>
                <td className="py-0.5 px-2 text-center">{r.supplierCode ?? "—"}</td>
                <td className="py-0.5 px-2 font-mono text-center">{r.numberPlate ?? "—"}</td>
                <td className="py-0.5 px-2 text-center">{fmtD(r.offloadDate ?? null)}</td>
                <td className="py-0.5 px-2 text-center">{fmtD(r.borderDate)}</td>
                <td className="py-0.5 px-2 text-center">{r.transporter ?? "—"}</td>
                <td className="py-0.5 px-2 text-center">{r.location ?? "—"}</td>
                <td className="py-0.5 px-2 text-end">{formatUsd(r.dutyFee, 0)}</td>
                <td className="py-0.5 px-2 text-end text-success-soft-foreground">
                  {r.clearedAmount > 0 ? formatUsd(r.clearedAmount, 0) : "—"}
                </td>
                <td className="py-0.5 px-2 text-end font-semibold">{formatUsd(r.remainingAmount, 0)}</td>
                <td className="py-0.5 px-2 text-center">
                  {r.allocationStatus === "Partially Cleared" ? (
                    <Badge variant="warning" className="text-[11px] no-default-active-elevate">
                      {t("git-mockup.partial")}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[11px] no-default-active-elevate">
                      {t("git-mockup.open")}
                    </Badge>
                  )}
                </td>
                <td className="py-0.5 px-1 text-center">
                  <div className="flex flex-col gap-px">
                    <button
                      disabled={rowIdx === 0}
                      onClick={() => moveToTop(r.id)}
                      title={t("git-mockup.topPriority")}
                      data-testid={`button-move-top-${r.id}`}
                      className="disabled:opacity-20 hover:text-warning-soft-foreground text-muted-foreground transition-colors"
                    >
                      <ChevronsUp className="h-3 w-3" />
                    </button>
                    <button
                      disabled={rowIdx === 0}
                      onClick={() => moveRow(r.id, "up")}
                      title={t("git-mockup.moveUp")}
                      data-testid={`button-move-up-${r.id}`}
                      className="disabled:opacity-20 hover:text-blue-600 dark:hover:text-blue-400 text-muted-foreground transition-colors"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      disabled={rowIdx === visibleOpenPartial.length - 1}
                      onClick={() => moveRow(r.id, "down")}
                      title={t("git-mockup.moveDown")}
                      data-testid={`button-move-down-${r.id}`}
                      className="disabled:opacity-20 hover:text-blue-600 dark:hover:text-blue-400 text-muted-foreground transition-colors"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}

          {hasBalance &&
            (() => {
              const rawBal = ledgerBalance ?? openSum;
              const isDebit = rawBal > 0;
              const isCredit = rawBal < 0;
              const baseCls = isDebit
                ? "bg-green-600 text-white font-bold"
                : isCredit
                  ? "bg-destructive text-white font-bold"
                  : "bg-slate-500 text-white font-bold";
              const balLabel = isDebit ? "Dr" : isCredit ? "Cr" : "";
              if (hasAdjustments && adjustedBalance !== null) {
                if (isReconciled)
                  return (
                    <AgentBalanceRow
                      className={cn(baseCls, "opacity-70")}
                      amount={Math.abs(rawBal)}
                      side={balLabel}
                      mergedTrailingCells
                    />
                  );
                const adjAbs = Math.abs(adjustedBalance);
                const adjLabel = adjustedBalance >= 0 ? "Dr" : "Cr";
                const resolveAdjRowCls = () =>
                  isMismatch && !allBudgetDesignated
                    ? "bg-destructive text-white font-bold"
                    : adjustedBalance > 0
                      ? "bg-green-600 text-white font-bold"
                      : adjustedBalance < 0
                        ? "bg-destructive text-white font-bold"
                        : "bg-slate-500 text-white font-bold";
                const adjRowCls = resolveAdjRowCls();
                return <AgentBalanceRow className={adjRowCls} amount={adjAbs} side={adjLabel} mergedTrailingCells />;
              }
              return <AgentBalanceRow className={baseCls} amount={Math.abs(rawBal)} side={balLabel} />;
            })()}
          {(clearedRows.length > 0 || (isReconciled && openAndPartial.length > 0)) && (
            <AgentCardTableContent
              clearedRows={clearedRows}
              isReconciled={isReconciled}
              openAndPartial={openAndPartial}
              showCleared={showCleared}
            />
          )}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

function AgentBalanceRow({
  className,
  amount,
  side,
  mergedTrailingCells = false,
}: {
  className: string;
  amount: number;
  side: string;
  mergedTrailingCells?: boolean;
}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <tr className={className}>
      <td colSpan={9} className="py-2 px-3 text-[11px] uppercase tracking-widest font-semibold">
        {t("git-mockup.accountBalance")}
      </td>
      <td className="py-2 px-3 text-end text-sm font-bold tabular-nums" data-label="Balance">
        {formatUsd(amount, 0)}
        {side && <span className="ms-1.5 text-[11px] opacity-80 font-semibold">({side})</span>}
      </td>
      {mergedTrailingCells ? (
        <td colSpan={2} />
      ) : (
        <>
          <td />
          <td />
        </>
      )}
    </tr>
  );
}
