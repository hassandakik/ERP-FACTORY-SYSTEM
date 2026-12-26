// Extracted from ./AgentCard.tsx to keep that module under the source-size cap.
import type { Dispatch, SetStateAction } from "react";
import { Badge } from "@/components/ui/badge";
import { Boxes, Check, Coins, Plus, Trash2, Truck, Wallet, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAgentCardState } from "./useAgentCardState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

/** Opens the manual entry form. */
function AddManualEntryButton({
  setShowAdjForm,
  agentName,
}: {
  setShowAdjForm: Dispatch<SetStateAction<boolean>>;
  agentName: string;
}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <button
      type="button"
      onClick={() => setShowAdjForm(true)}
      className="flex items-center justify-center h-5 w-5 rounded-full border border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary hover:text-primary transition-colors"
      title={t("git-mockup.addManualEntry")}
      data-testid={`button-adj-add-${agentName}`}
    >
      <Plus className="h-3 w-3" />
    </button>
  );
}

export function AgentCardSection({
  adjustments,
  agentName,
  createAdjMutation,
  deleteAdjMutation,
  newAmount,
  newDesc,
  newType,
  saveAdj,
  setNewAmount,
  setNewDesc,
  setNewType,
  setShowAdjForm,
  showAdjForm,
}: Pick<
  ReturnType<typeof useAgentCardState>,
  | "adjustments"
  | "agentName"
  | "createAdjMutation"
  | "deleteAdjMutation"
  | "newAmount"
  | "newDesc"
  | "newType"
  | "saveAdj"
  | "setNewAmount"
  | "setNewDesc"
  | "setNewType"
  | "setShowAdjForm"
  | "showAdjForm"
>) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="border-b">
      {adjustments.length > 0 && (
        <AgentAdjustmentList adjustments={adjustments} deleteAdjMutation={deleteAdjMutation} />
      )}
      {showAdjForm ? (
        <div className="px-3 py-2 flex items-center gap-1.5 flex-wrap">
          <input
            autoFocus
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && saveAdj()}
            placeholder={t("git-mockup.descriptionEGPeage")}
            className="flex-1 min-w-[140px] text-xs rounded-sm border border-input bg-background px-2 py-1 focus:outline-hidden focus:ring-1 focus:ring-ring"
            data-testid={`input-adj-desc-${agentName}`}
          />
          <input
            type="number"
            min="0"
            step="any"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && saveAdj()}
            placeholder={t("git-mockup.amount")}
            className="w-24 text-xs rounded-sm border border-input bg-background px-2 py-1 focus:outline-hidden focus:ring-1 focus:ring-ring text-end"
            data-testid={`input-adj-amount-${agentName}`}
          />
          <div className="flex rounded-sm border border-input overflow-hidden text-[11px] font-bold shrink-0">
            <button
              type="button"
              onClick={() => setNewType("debit")}
              className={cn(
                "px-2.5 py-1 transition-colors",
                newType === "debit" ? "bg-green-600 text-white" : "bg-background text-muted-foreground hover:bg-muted"
              )}
              data-testid={`button-adj-debit-${agentName}`}
            >
              {t("git-mockup.dr")}
            </button>
            <button
              type="button"
              onClick={() => setNewType("credit")}
              className={cn(
                "px-2.5 py-1 transition-colors",
                newType === "credit"
                  ? "bg-destructive text-white"
                  : "bg-background text-muted-foreground hover:bg-muted"
              )}
              data-testid={`button-adj-credit-${agentName}`}
            >
              {t("git-mockup.cr")}
            </button>
          </div>
          <button
            type="button"
            onClick={saveAdj}
            disabled={createAdjMutation.isPending}
            className="px-2.5 py-1 rounded-sm bg-primary text-primary-foreground text-[11px] font-semibold disabled:opacity-50 shrink-0"
            data-testid={`button-adj-save-${agentName}`}
          >
            {createAdjMutation.isPending ? "…" : t("git-mockup.save")}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAdjForm(false);
              setNewDesc("");
              setNewAmount("");
              setNewType("debit");
            }}
            className="p-1 text-muted-foreground hover:text-foreground"
            title={t("git-mockup.cancel")}
          >
            <XIcon className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <div className="px-3 py-1.5 flex justify-end">
          <AddManualEntryButton setShowAdjForm={setShowAdjForm} agentName={agentName} />
        </div>
      )}
    </div>
  );
}

export function AgentCardStats({
  activePreviewRows,
  agentName,
  balanceKind,
  containerCount,
  displayBalance,
  upcomingDuty,
}: Pick<
  ReturnType<typeof useAgentCardState>,
  "activePreviewRows" | "agentName" | "balanceKind" | "containerCount" | "displayBalance" | "upcomingDuty"
>) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div className="grid grid-cols-2 gap-2.5 border-b border-violet-200/50 bg-violet-50/40 p-3 dark:border-violet-500/15 dark:bg-slate-950/70 lg:grid-cols-4">
      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/80 px-3 py-3 dark:border-emerald-500/25 dark:bg-emerald-500/10">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-soft-foreground">
          <Wallet className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-muted-foreground">{t("git-mockup.accountBalance")}</p>
          <p
            className={cn(
              "truncate text-lg font-bold tabular-nums",
              displayBalance !== null && displayBalance < 0
                ? "text-destructive-soft-foreground"
                : "text-success-soft-foreground"
            )}
            data-testid={`agent-balance-${agentName}`}
          >
            {displayBalance === null ? t("git-mockup.unavailable") : formatUsd(Math.abs(displayBalance), 0)}
            {balanceKind && <span className="ms-1 text-xs font-semibold">({balanceKind})</span>}
          </p>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border/70 bg-background/90 px-3 py-3 dark:bg-violet-500/10">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-700 dark:text-violet-300">
          <Boxes className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-muted-foreground">{t("git-mockup.containers")}</p>
          <p className="text-lg font-bold tabular-nums text-foreground">{containerCount}</p>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border/70 bg-background/90 px-3 py-3 dark:bg-violet-500/10">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
          <Truck className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-muted-foreground">{t("git-mockup.inTransit")}</p>
          <p className="text-lg font-bold tabular-nums text-foreground">{activePreviewRows.length}</p>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border/70 bg-background/90 px-3 py-3 dark:bg-amber-500/10">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning-soft-foreground">
          <Coins className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-muted-foreground">{t("git-mockup.upcomingDuty")}</p>
          <p className="truncate text-lg font-bold tabular-nums text-foreground">{formatUsd(upcomingDuty, 0)}</p>
        </div>
      </div>
    </div>
  );
}

export function AgentCardNoteEditor({
  agentName,
  cancelNote,
  draftNote,
  saveNote,
  setDraftNote,
}: Pick<ReturnType<typeof useAgentCardState>, "agentName" | "cancelNote" | "draftNote" | "saveNote" | "setDraftNote">) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="flex-1 flex items-start gap-1.5">
      <textarea
        autoFocus
        value={draftNote}
        onChange={(e) => setDraftNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            saveNote();
          }
          if (e.key === "Escape") cancelNote();
        }}
        placeholder={t("git-mockup.eGPeage400")}
        rows={2}
        className="flex-1 text-xs rounded-sm border border-warning-soft-border bg-white dark:bg-amber-950/30 px-2 py-1 text-warning-soft-foreground resize-none focus:outline-hidden focus:ring-1 focus:ring-amber-400"
        data-testid={`input-note-${agentName}`}
      />
      <button
        onClick={saveNote}
        title={t("git-mockup.save")}
        className="mt-0.5 text-success-soft-foreground hover:text-success-soft-foreground"
        data-testid={`button-save-note-${agentName}`}
      >
        <Check className="h-4 w-4" />
      </button>
      <button
        onClick={cancelNote}
        title={t("git-mockup.cancel")}
        className="mt-0.5 text-muted-foreground hover:text-foreground"
      >
        <XIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

function AgentAdjustmentList({
  adjustments,
  deleteAdjMutation,
}: Pick<ReturnType<typeof useAgentCardState>, "adjustments" | "deleteAdjMutation">) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div className="px-3 pt-2 space-y-1">
      {adjustments.map((a) => (
        <div key={a.id} className="flex items-center gap-2 text-xs">
          <span className="flex-1 text-foreground truncate">{a.description}</span>
          <span
            className={cn(
              "font-semibold tabular-nums shrink-0",
              a.type === "debit" ? "text-success-soft-foreground" : "text-destructive-soft-foreground"
            )}
          >
            {a.type === "debit" ? "+" : "−"}
            {formatUsd(a.amount, 0)}
          </span>
          <Badge
            variant="outline"
            className={cn(
              "text-[11px] shrink-0 no-default-active-elevate",
              a.type === "debit"
                ? "text-success-soft-foreground border-success"
                : "text-destructive-soft-foreground border-destructive"
            )}
          >
            {a.type === "debit" ? t("git-mockup.dr") : t("git-mockup.cr")}
          </Badge>
          <button
            onClick={voidAsync(async () => {
              if (await confirmDestructive(t("git-mockup.delete"))) deleteAdjMutation.mutate(a.id);
            })}
            disabled={deleteAdjMutation.isPending}
            className="shrink-0 text-muted-foreground hover:text-destructive-soft-foreground transition-colors disabled:opacity-40"
            title={t("git-mockup.remove")}
            data-testid={`button-delete-adj-${a.id}`}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}
