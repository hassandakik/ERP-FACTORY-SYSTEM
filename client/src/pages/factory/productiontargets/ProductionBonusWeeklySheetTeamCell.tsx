// Extracted from ./ProductionBonusWeeklySheetView.tsx
import { UserRound, UsersRound } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { NumericInput } from "@/components/ui/numeric-input";
import { avatarStyles } from "./ProductionBonusWeeklySheetLinkedDailyProgress";
import type { BonusSheetWorker } from "@/pages/factory/productiontargets/ProductionBonusWeeklySheetLinkedDailyProgressHelpers";
import type { useProductionBonusWeeklySheetState } from "./ProductionBonusWeeklySheetLinkedDailyProgress";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

export function ProductionBonusWeeklySheetTeamCell({
  members,
  manualMode,
  manuallyPaidIds,
  t,
  selected,
  onToggle,
  index,
  manualAmounts,
  onAmountChange,
}: {
  members: BonusSheetWorker[];
  manualMode: boolean;
  manuallyPaidIds: number[];
  t: ReturnType<typeof useProductionBonusWeeklySheetState>["t"];
  selected: number[];
  onToggle: (workerId: number, checked: boolean) => void;
  index: number;
  manualAmounts: Record<number, string>;
  onAmountChange: ((workerId: number, amount: string) => void) | undefined;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <th
      scope="row"
      rowSpan={members.length}
      className="sticky start-0 z-10 border-b border-e border-border/50 bg-card px-2 py-2 text-start align-top group-hover:bg-muted sm:px-3"
    >
      <div
        className={
          members.length > 1 ? "overflow-hidden rounded-xl border-2 border-violet-500/40 bg-violet-500/[0.06]" : ""
        }
        data-linked-workers={members.length > 1 ? "true" : undefined}
      >
        {members.length > 1 && (
          <div className="flex items-center gap-1.5 border-b border-violet-500/25 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
            <UsersRound className="h-3.5 w-3.5" aria-hidden="true" />
            {mtNode("factory-production.linkedTeamWorkers", { count: members.length })}
          </div>
        )}
        {members.map((member, memberIndex) => {
          const alreadyPaidManually = manualMode && manuallyPaidIds.includes(member.workerId);
          const eligible = !alreadyPaidManually && (manualMode || member.readyDays > 0);
          const memberState = () => {
            if (eligible) return t("ready");
            if (member.paidDays) return t("paidStatus");
            if (member.weeklyProjected) return mt("factory-production.bonusProjected");
            if (member.weeklyApproved) return mt("factory-production.bonusApproved");
            if (member.weeklyDays) return mt("factory-production.weeklyBonus");
            if (member.needsSetup) return t("needsSetup");
            if (member.blockedDays) return t("needsReview");
            return t("sheetNoExtra");
          };
          return (
            <div
              key={member.workerId}
              className={
                "flex min-h-[80px] items-start gap-2 px-2 py-2 " +
                (memberIndex > 0 ? "border-t border-violet-500/20 " : "") +
                (members.length > 1 ? "sm:px-3" : "")
              }
            >
              <Checkbox
                checked={selected.includes(member.workerId)}
                disabled={!eligible}
                aria-label={t("selectBonus") + " " + member.workerName}
                title={bonusStatusLabel(alreadyPaidManually, eligible, member)}
                onCheckedChange={(checked) => onToggle(member.workerId, checked === true)}
              />
              <span
                className={
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full " +
                  avatarStyles[(index + memberIndex) % avatarStyles.length]
                }
              >
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <button
                  type="button"
                  dir="auto"
                  disabled={!eligible}
                  aria-label={mt("factory-production.select", { workerName: String(member.workerName) })}
                  onClick={() => onToggle(member.workerId, !selected.includes(member.workerId))}
                  className="block max-w-[15rem] break-words text-start text-sm font-semibold hover:underline disabled:cursor-not-allowed disabled:no-underline"
                >
                  {member.workerName}
                </button>
                {memberIndex > 0 && (
                  <span className="block text-xs font-semibold text-violet-700 dark:text-violet-300" dir="auto">
                    {mtNode("factory-production.linkedTo", { workerName: members[0].workerName })}
                  </span>
                )}
                <span
                  className={
                    "mt-1 inline-flex max-w-full break-words rounded-md border px-2 py-0.5 text-xs font-medium " +
                    weeklyActivityClass(member)
                  }
                >
                  {alreadyPaidManually
                    ? mt("factory-production.manualPaid")
                    : manualMode
                      ? mt("factory-production.enterManualPayment")
                      : memberState()}
                </span>
                {manualMode && selected.includes(member.workerId) && !alreadyPaidManually && (
                  <label className="mt-2 flex flex-wrap items-center gap-2 text-xs font-medium text-foreground">
                    <span className="shrink-0">{mt("factory-production.pay")}</span>
                    <ManualBonusUsdForSection
                      member={member}
                      manualAmounts={manualAmounts}
                      onAmountChange={onAmountChange}
                    />
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </th>
  );
}

function weeklyActivityClass(member: BonusSheetWorker) {
  return member.weeklyDays || member.weeklyProjected || member.weeklyApproved
    ? "border-indigo-500/20 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
    : "border-border/70 bg-muted/70 text-muted-foreground";
}

function bonusStatusLabel(alreadyPaidManually: boolean, eligible: boolean, member: BonusSheetWorker) {
  return alreadyPaidManually
    ? factoryProductionText("factory-production.manualBonusAlreadyPaid")
    : !eligible && (member.weeklyProjected || member.weeklyApproved || member.weeklyDays)
      ? factoryProductionText("factory-production.weeklyFlatBonusesAre")
      : !eligible
        ? factoryProductionText("factory-production.noApprovedOrPayable")
        : undefined;
}

function ManualBonusUsdForSection({
  member,
  manualAmounts,
  onAmountChange,
}: {
  member: BonusSheetWorker;
  manualAmounts: Record<number, string>;
  onAmountChange: ((workerId: number, amount: string) => void) | undefined;
}) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <NumericInput
      min="0.01"
      max="1000000"
      step="0.01"
      inputMode="decimal"
      aria-label={mt("factory-production.manualBonusUsdFor", { workerName: String(member.workerName) })}
      placeholder="0.00"
      className="h-10 w-[112px] text-sm tabular-nums"
      value={manualAmounts[member.workerId] ?? ""}
      onChange={(event) => onAmountChange?.(member.workerId, event.target.value)}
    />
  );
}
