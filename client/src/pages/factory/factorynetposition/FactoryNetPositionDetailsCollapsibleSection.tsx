// Extracted from ./FactoryNetPositionDetails.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { AccountDisplayLayout } from "../../accounts/DisplayAccountGroups";
import type { InlineOrderActions } from "@/components/accounts/InlineOrderButtons";
import type { AccountItem } from "./detailsTypes";
import { CategoryGroup } from "./FactoryNetPositionDetailsCategoryGroup";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

export function CollapsibleSection({
  id,
  title,
  subtitle,
  accentColor,
  icon,
  total,
  totalLabel,
  totalColor,
  accounts,
  amountColor,
  formatAmount,
  displayLayout,
  orderActions,
  onFxClick,
}: {
  id: string;
  title: string;
  subtitle?: string;
  accentColor: string;
  icon: React.ReactNode;
  total: number;
  totalLabel: string;
  totalColor: string;
  accounts: AccountItem[];
  amountColor: string;
  formatAmount: (n: number) => string;
  displayLayout?: AccountDisplayLayout;
  orderActions?: InlineOrderActions;
  onFxClick?: (side: "gain" | "loss") => void;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const [open, setOpen] = useState(true);

  const layoutGroups = (displayLayout?.nodes || []).filter((n) => n.type === "group");
  const membership = new Map(
    (displayLayout?.nodes || [])
      .filter((n) => n.type === "ledger" && n.parentKey)
      .map((n) => [Number(n.key.slice(7)), n])
  );
  const labels = new Map(
    layoutGroups.map((n) => [`display:${n.key}`, n.name || factoryBooksText("factory-books.group")])
  );
  const groupOrder = new Map(layoutGroups.map((n) => [`display:${n.key}`, n.order]));
  const grouped = accounts.reduce<Record<string, AccountItem[]>>((acc, item) => {
    const member = item.id ? membership.get(item.id) : undefined;
    const cat = member?.parentKey ? `display:${member.parentKey}` : item.category || "Other";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});
  const sortedCategories = Object.entries(grouped)
    .map(([key, items]) => {
      if (labels.has(key))
        items.sort(
          (a, b) => (membership.get(a.id || -1)?.order ?? 10000) - (membership.get(b.id || -1)?.order ?? 10000)
        );
      return [key, items] as const;
    })
    .sort(([ak, a], [bk, b]) => {
      const ai = groupOrder.get(ak),
        bi = groupOrder.get(bk);
      if (ai != null && bi != null) return ai - bi;
      if (ai != null) return -1;
      if (bi != null) return 1;
      return b.reduce((s, x) => s + x.value, 0) - a.reduce((s, x) => s + x.value, 0);
    });

  const groupKeys = sortedCategories.filter(([key]) => labels.has(key)).map(([key]) => key.slice("display:".length));
  return (
    <Card data-testid={`card-${id}`} className="flex flex-col">
      <CardHeader className="cursor-pointer select-none pb-3" onClick={() => setOpen((v) => !v)}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitleSection accentColor={accentColor} icon={icon} title={title} subtitle={subtitle} />
          <div className="flex items-center gap-3">
            <span className={`shrink-0 whitespace-nowrap text-2xl font-bold font-mono ${totalColor}`}>
              {formatAmount(total)}
            </span>
            {open ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:-scale-x-100" />
            )}
          </div>
        </div>
      </CardHeader>

      {open && (
        <CardContent className="pt-0 flex-1 space-y-2">
          {sortedCategories.length > 0 ? (
            <>
              {sortedCategories.map(([cat, catAccounts]) => (
                <CategoryGroup
                  key={cat}
                  category={labels.get(cat) || cat}
                  accounts={catAccounts}
                  groupKey={labels.has(cat) ? cat.slice("display:".length) : null}
                  groupSiblings={groupKeys}
                  actions={orderActions}
                  onFxClick={onFxClick}
                  amountColor={amountColor}
                  formatAmount={formatAmount}
                  accentColor={totalColor}
                />
              ))}
              <div className="flex justify-between items-center px-4 py-2.5 rounded-md bg-muted/60 font-bold text-sm mt-1">
                <span>{totalLabel}</span>
                <span className={`shrink-0 whitespace-nowrap font-mono ${totalColor}`}>{formatAmount(total)}</span>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground text-center py-4">{t("factory-books.noDataRecorded")}</p>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function CardTitleSection({
  accentColor,
  icon,
  title,
  subtitle,
}: {
  accentColor: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string | undefined;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className={accentColor}>{icon}</span>
      <div>
        <CardTitle className={`flex items-center gap-2 text-lg ${accentColor}`}>{title}</CardTitle>
        {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
    </div>
  );
}
