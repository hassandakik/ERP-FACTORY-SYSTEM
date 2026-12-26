import { Badge } from "@/components/ui/badge";
import { RotateCcw, MessageCircle, CheckCircle2, ArrowUp, Building2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { AgentCardTable } from "./AgentCardTable";
import { AgentCardTransit } from "./AgentCardTransit";
import type { AgentDutySummary } from "./types";
import { WARNING_META } from "./types";
import { useAgentCardState } from "./useAgentCardState";
import { AgentCardSection, AgentCardStats } from "./AgentCardSection";
import { AgentCardNote } from "./AgentCardNote";
import { ReplacePrepaidContainerDialog } from "./ReplacePrepaidContainerDialog";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

/** How sure the match between agent and ledger account is. */
function AgentConfidenceBadge({
  confidenceBadge,
}: {
  confidenceBadge: { label: string; cls: string } | { label: string; cls: string } | { label: string; cls: string };
}) {
  return (
    <div className="flex min-w-0 justify-end">
      <Badge
        className={cn(
          "max-w-full truncate border px-2 py-1 text-[10px] font-semibold no-default-active-elevate sm:text-[11px]",
          confidenceBadge.cls
        )}
      >
        {confidenceBadge.label}
      </Badge>
    </div>
  );
}

export function AgentCard(props: { agent: AgentDutySummary; companyId: number; waGroupChatId?: string }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const {
    activePreviewRows,
    adjustedBalance,
    adjustments,
    agentName,
    allBudgetDesignated,
    balanceKind,
    cancelNote,
    clearedRows,
    confidenceBadge,
    containerCount,
    createAdjMutation,
    deleteAdjMutation,
    designatedPrepaidSum,
    displayBalance,
    draftNote,
    editingNote,
    effectivePrepaidIds,
    hasAdjustments,
    hasBalance,
    isCustomOrder,
    isDbOverride,
    isMismatch,
    isReconciled,
    ledgerBalance,
    moveRow,
    moveToTop,
    newAmount,
    newDesc,
    newType,
    note,
    openAndPartial,
    openSum,
    prepaidBudget,
    prepaidTransitRows,
    remainingTransitRows,
    replaceAmountWarning,
    replacePrepaidMutation,
    replaceTarget,
    resetOrder,
    saveAdj,
    saveNote,
    sendToWhatsApp,
    setAllPrepaidMutation,
    setDraftNote,
    setEditingNote,
    setNewAmount,
    setNewDesc,
    setNewType,
    setReplaceAmountWarning,
    setReplaceConfirmDiff,
    setReplaceTarget,
    setShowAdjForm,
    setShowCleared,
    setTransitTransporterFilter,
    showAdjForm,
    showCleared,
    transitTransporterFilter,
    upcomingDuty,
    visibleOpenPartial,
    waGroupChatId,
    waSending,
    warnings,
  } = useAgentCardState(props);

  return (
    <>
      <div className="space-y-2" data-testid={`agent-card-${agentName}`}>
        {waGroupChatId && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={voidAsync(sendToWhatsApp)}
              disabled={waSending}
              title={t("git-mockup.sendBalanceToWhatsapp", { agentName: String(agentName) })}
              data-testid={`button-wa-send-${agentName}`}
              className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-success-soft-border bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-emerald-900/15 transition-colors hover:bg-emerald-500 disabled:opacity-60"
            >
              {waSending ? (
                <span className="animate-spin inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full" />
              ) : (
                <MessageCircle className="h-3.5 w-3.5" />
              )}
              {waSending ? t("git-mockup.sending") : t("git-mockup.sendToWhatsapp")}
            </button>
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-violet-200/70 bg-card shadow-[0_10px_32px_-22px_rgba(29,75,149,0.4)] dark:border-violet-400/20 dark:shadow-[0_18px_48px_-22px_rgba(0,0,0,0.7)]">
          <div className="relative grid min-h-16 grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center gap-2 border-b border-violet-300/20 bg-blue-950 px-3 py-3 text-white sm:px-5">
            <div className="flex justify-start">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-300/25 bg-violet-500/25 text-violet-200 shadow-inner">
                <Building2 className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
            </div>
            <h3
              className="min-w-0 truncate text-center text-base font-extrabold uppercase tracking-wider text-white sm:text-lg"
              title={agentName}
            >
              {agentName}
            </h3>
            <AgentConfidenceBadge confidenceBadge={confidenceBadge} />
          </div>

          <AgentCardStats
            activePreviewRows={activePreviewRows}
            agentName={agentName}
            balanceKind={balanceKind}
            containerCount={containerCount}
            displayBalance={displayBalance}
            upcomingDuty={upcomingDuty}
          />

          {warnings.map((code) => {
            const meta = WARNING_META[code];
            const Icon = meta.icon;
            return (
              <div key={code} className={cn("px-3 py-1.5 border-b text-xs flex gap-2 items-start", meta.className)}>
                <Icon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{meta.message}</span>
              </div>
            );
          })}

          {(editingNote || note) && (
            <AgentCardNote
              editingNote={editingNote}
              agentName={agentName}
              cancelNote={cancelNote}
              draftNote={draftNote}
              saveNote={saveNote}
              setDraftNote={setDraftNote}
              note={note}
              setEditingNote={setEditingNote}
            />
          )}

          <AgentCardSection
            adjustments={adjustments}
            agentName={agentName}
            createAdjMutation={createAdjMutation}
            deleteAdjMutation={deleteAdjMutation}
            newAmount={newAmount}
            newDesc={newDesc}
            newType={newType}
            saveAdj={saveAdj}
            setNewAmount={setNewAmount}
            setNewDesc={setNewDesc}
            setNewType={setNewType}
            setShowAdjForm={setShowAdjForm}
            showAdjForm={showAdjForm}
          />

          {isReconciled && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-success-soft border-b border-success-soft-border text-xs text-success-soft-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground shrink-0" />
              <span>{t("git-mockup.manualEntriesReconcileWith")}</span>
            </div>
          )}
          {isCustomOrder && (
            <div className="mx-3 my-2 flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-xs text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
              <ArrowUp className="h-3 w-3 shrink-0" />
              <span className="font-semibold">{t("git-mockup.customPriorityOrderActive")}</span>
              <span className="text-blue-600 dark:text-blue-400">{t("git-mockup.overpaymentWillBeAllocated")}</span>
              <button
                onClick={resetOrder}
                className="ms-auto flex min-h-7 items-center gap-1 rounded-lg border border-sky-300 bg-background/70 px-2.5 py-1 font-medium text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-400/30 dark:text-sky-200 dark:hover:bg-sky-500/20"
                data-testid={`button-reset-order-${agentName}`}
              >
                <RotateCcw className="h-3 w-3" />
                {t("git-mockup.resetToAutoFifo")}
              </button>
            </div>
          )}
          {isDbOverride && prepaidTransitRows.length > 0 && (
            <div className="flex justify-end px-3 py-1 border-b">
              <button
                onClick={() => setAllPrepaidMutation.mutate([])}
                disabled={setAllPrepaidMutation.isPending}
                className="flex items-center gap-1 px-2 py-0.5 rounded-sm border border-muted text-xs text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                data-testid={`button-reset-prepaid-transit-${agentName}`}
              >
                <RotateCcw className="h-3 w-3" />
                {t("git-mockup.resetToAuto")}
              </button>
            </div>
          )}

          <AgentCardTable
            agentName={agentName}
            prepaidTransitRows={prepaidTransitRows}
            visibleOpenPartial={visibleOpenPartial}
            openAndPartial={openAndPartial}
            isReconciled={isReconciled}
            showCleared={showCleared}
            setShowCleared={setShowCleared}
            isDbOverride={isDbOverride}
            effectivePrepaidIds={effectivePrepaidIds}
            setAllPrepaidMutate={(ids) => setAllPrepaidMutation.mutate(ids)}
            remainingTransitRows={remainingTransitRows}
            setReplaceTarget={setReplaceTarget}
            setReplaceAmountWarning={setReplaceAmountWarning}
            setReplaceConfirmDiff={setReplaceConfirmDiff}
            isCustomOrder={isCustomOrder}
            moveRow={moveRow}
            moveToTop={moveToTop}
            ledgerBalance={ledgerBalance}
            openSum={openSum}
            hasBalance={hasBalance}
            hasAdjustments={hasAdjustments}
            adjustedBalance={adjustedBalance}
            isMismatch={isMismatch}
            allBudgetDesignated={allBudgetDesignated}
            clearedRows={clearedRows}
          />

          {activePreviewRows.length > 0 && (
            <AgentCardTransit
              agentName={agentName}
              remainingTransitRows={remainingTransitRows}
              prepaidTransitRows={prepaidTransitRows}
              effectivePrepaidIds={effectivePrepaidIds}
              setAllPrepaidMutate={(ids) => setAllPrepaidMutation.mutate(ids)}
              prepaidBudget={prepaidBudget}
              designatedPrepaidSum={designatedPrepaidSum}
              transitTransporterFilter={transitTransporterFilter}
              setTransitTransporterFilter={setTransitTransporterFilter}
            />
          )}
        </div>
      </div>

      <ReplacePrepaidContainerDialog
        replaceTarget={replaceTarget}
        setReplaceTarget={setReplaceTarget}
        setReplaceAmountWarning={setReplaceAmountWarning}
        replaceAmountWarning={replaceAmountWarning}
        remainingTransitRows={remainingTransitRows.filter((row) => !row.trackingOnly)}
        replacePrepaidMutation={replacePrepaidMutation}
      />
    </>
  );
}
