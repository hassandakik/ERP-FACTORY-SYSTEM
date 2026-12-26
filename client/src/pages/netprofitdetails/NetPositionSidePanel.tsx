import { EmptyState } from "@/components/ui/page-state";
/**
 * Assets / liabilities / equity side panels for the Net Position Details page,
 * extracted from NetProfitDetails.tsx.
 */
import { useState, type ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { ChevronDown, ChevronRight, ArrowUpRight, ArrowDownRight, Scale } from "lucide-react";
import type { AccountDisplayLayout } from "../accounts/DisplayAccountGroups";
import { type InlineOrderActions } from "@/components/accounts/InlineOrderButtons";
import { CategoryGroup, type AccountItem } from "./CategoryGroup";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";
export type { AccountItem, BreakdownItem } from "./CategoryGroup";

export function SidePanel({
  id,
  title,
  subtitle,
  side,
  total,
  accounts,
  formatAmount,
  displayLayout,
  orderActions,
  onFxClick,
  informationalGroup,
  groupExpansion,
}: {
  id: string;
  title: string;
  subtitle?: string;
  side: "asset" | "liability" | "equity";
  total: number;
  accounts: AccountItem[];
  formatAmount: (n: number) => string;
  displayLayout?: AccountDisplayLayout;
  orderActions?: InlineOrderActions;
  onFxClick?: (side: "gain" | "loss") => void;
  /** Sibling of account groups; caller determines whether its amount is included in total. */
  informationalGroup?: ReactNode;
  groupExpansion?: { open: boolean };
}) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  const [manual, setManual] = useState<{
    command: typeof groupExpansion;
    panelOpen: boolean;
    groups: Record<string, boolean>;
  }>({ command: undefined, panelOpen: true, groups: {} });
  const current =
    manual.command === groupExpansion
      ? manual
      : { command: groupExpansion, panelOpen: true, groups: {} as Record<string, boolean> };
  const open = current.panelOpen;

  const layoutGroups = (displayLayout?.nodes || []).filter((n) => n.type === "group");
  const layoutMembership = new Map(
    (displayLayout?.nodes || [])
      .filter((n) => n.type === "ledger" && n.parentKey)
      .map((n) => [Number(n.key.slice(7)), n])
  );
  const layoutGroupNames = new Map(layoutGroups.map((n) => [`display:${n.key}`, n.name || "Group"]));
  const layoutOrder = new Map(layoutGroups.map((n) => [`display:${n.key}`, n.order]));
  // A group can have accounts on both sides. Partition each side separately,
  // so liabilities never cancel assets and dashboard totals never change.
  const grouped = accounts.reduce<Record<string, AccountItem[]>>((acc, item) => {
    const membership = item.id ? layoutMembership.get(item.id) : undefined;
    const category = membership?.parentKey ? `display:${membership.parentKey}` : item.category || "Other";
    if (!acc[category]) acc[category] = [];
    acc[category].push(item);
    return acc;
  }, {});
  const sortedCategories = Object.entries(grouped)
    .map(([key, items]) => {
      if (layoutGroupNames.has(key)) {
        items.sort(
          (a, b) =>
            (layoutMembership.get(a.id || -1)?.order ?? 10000) - (layoutMembership.get(b.id || -1)?.order ?? 10000)
        );
      }
      return [key, items] as const;
    })
    .sort(([keyA, a], [keyB, b]) => {
      const aRank = layoutOrder.get(keyA),
        bRank = layoutOrder.get(keyB);
      if (aRank != null && bRank != null) return aRank - bRank;
      if (aRank != null) return -1;
      if (bRank != null) return 1;
      return b.reduce((s, x) => s + Math.abs(x.value), 0) - a.reduce((s, x) => s + Math.abs(x.value), 0);
    });

  const groupKeys = sortedCategories
    .filter(([key]) => layoutGroupNames.has(key))
    .map(([key]) => key.slice("display:".length));
  const isAsset = side === "asset";
  const isEquity = side === "equity";
  const headerGradient = isAsset
    ? "bg-emerald-500/10 dark:bg-emerald-500/15"
    : isEquity
      ? "bg-blue-500/10 dark:bg-blue-500/15"
      : "bg-rose-500/10 dark:bg-rose-500/15";
  const totalColor = isAsset
    ? "text-success-soft-foreground"
    : isEquity
      ? "text-violet-600 dark:text-violet-400"
      : "text-destructive-soft-foreground";
  const iconBg = getIconBg(isAsset, isEquity);
  const footerBg = getFooterBg(isAsset, isEquity);
  const displayTotal = isEquity ? Math.abs(total) : total;
  const totalSide = getTotalSide(isEquity, total);

  const renderCategoryGroup = () =>
    open && (
      <CardContent className="pt-3 pb-4 flex-1 space-y-2">
        {sortedCategories.length > 0 || informationalGroup ? (
          <>
            {sortedCategories.map(([cat, catAccounts]) => {
              const groupOpen = Object.hasOwn(current.groups, cat)
                ? current.groups[cat]
                : (groupExpansion?.open ?? false);
              return (
                <CategoryGroup
                  key={cat}
                  category={layoutGroupNames.get(cat) || cat}
                  accounts={catAccounts}
                  side={side}
                  formatAmount={formatAmount}
                  groupKey={layoutGroupNames.has(cat) ? cat.slice("display:".length) : null}
                  groupSiblings={groupKeys}
                  actions={orderActions}
                  onFxClick={onFxClick}
                  open={groupOpen}
                  onToggle={() => setManual({ ...current, groups: { ...current.groups, [cat]: !groupOpen } })}
                />
              );
            })}
            {informationalGroup}
            <div
              className={`flex justify-between items-center px-3 py-2.5 rounded-md border font-semibold text-sm mt-2 ${footerBg}`}
            >
              <span className="text-muted-foreground">
                {isAsset
                  ? t("netprofitdetails.totalAssets")
                  : isEquity
                    ? t("netprofitdetails.netEquityBalance")
                    : t("netprofitdetails.totalLiabilities")}
              </span>
              <span className={`font-mono tabular-nums ${totalColor}`}>
                {formatAmount(displayTotal)}
                {totalSide && <span className="text-xs font-normal ms-1">{totalSide}</span>}
              </span>
            </div>
          </>
        ) : (
          <EmptyState title={t("netprofitdetails.noDataRecorded")} />
        )}
      </CardContent>
    );
  const renderArrowDownRight = () => (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-center gap-3">
        <PositionSideIcon iconBg={iconBg} isAsset={isAsset} isEquity={isEquity} />
        <div>
          <div className={`font-semibold text-base ${totalColor}`}>{title}</div>
          {subtitle && <div className="text-xs text-muted-foreground mt-0.5">{subtitle}</div>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className={`text-2xl font-bold font-mono tabular-nums ${totalColor}`}>
          {formatAmount(displayTotal)}
          {totalSide && <span className="text-xs font-normal ms-1">{totalSide}</span>}
        </span>
        {open ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:-scale-x-100" />
        )}
      </div>
    </div>
  );
  return (
    <Card data-testid={`card-${id}`} className="flex flex-col overflow-hidden">
      <div
        className={`${headerGradient} px-5 py-4 cursor-pointer select-none`}
        {...activationProps(() => setManual({ ...current, panelOpen: !open }))}
      >
        {renderArrowDownRight()}
      </div>
      {renderCategoryGroup()}
    </Card>
  );
}
function getTotalSide(isEquity: boolean, total: number) {
  return isEquity && total !== 0 ? (total > 0 ? "Dr" : "Cr") : null;
}

function getFooterBg(isAsset: boolean, isEquity: boolean) {
  return isAsset
    ? "bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-200/60 dark:border-emerald-800/40"
    : isEquity
      ? "bg-violet-50/50 dark:bg-violet-950/30 border-violet-200/60 dark:border-violet-800/40"
      : "bg-rose-50/50 dark:bg-rose-950/30 border-rose-200/60 dark:border-rose-800/40";
}

function getIconBg(isAsset: boolean, isEquity: boolean) {
  return isAsset
    ? "bg-success-soft text-success-soft-foreground"
    : isEquity
      ? "bg-violet-100 dark:bg-violet-900/50 text-violet-600 dark:text-violet-400"
      : "bg-destructive-soft text-destructive-soft-foreground";
}

function PositionSideIcon({ iconBg, isAsset, isEquity }: { iconBg: string; isAsset: boolean; isEquity: boolean }) {
  return (
    <div className={`p-2 rounded-lg ${iconBg}`}>
      {isAsset ? (
        <ArrowUpRight className="h-4 w-4" />
      ) : isEquity ? (
        <Scale className="h-4 w-4" />
      ) : (
        <ArrowDownRight className="h-4 w-4" />
      )}
    </div>
  );
}
