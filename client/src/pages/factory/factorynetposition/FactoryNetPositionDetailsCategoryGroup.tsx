// Extracted from ./FactoryNetPositionDetailsCollapsibleSection.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { inlineDrag, type InlineOrderActions, InlineOrderButtons } from "@/components/accounts/InlineOrderButtons";
import type { AccountItem } from "./detailsTypes";
import { FactoryFxDisplayAmount } from "./components/FactoryFxDisplayAmount";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

function InsuranceSubGroup({
  accounts,
  amountColor,
  formatAmount,
}: {
  accounts: AccountItem[];
  amountColor: string;
  formatAmount: (n: number) => string;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const [open, setOpen] = useState(false);
  const total = accounts.reduce((s, a) => s + a.value, 0);

  return (
    <>
      <div className="flex items-center justify-between px-4 py-2 text-sm border-t border-border">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 font-medium text-foreground hover-elevate rounded-sm px-1 -ms-1"
          data-testid="button-insurance-group-toggle"
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 rtl:-scale-x-100" />
          )}
          {t("factory-books.insurance")}
          <Badge variant="outline" className="text-xs font-normal ms-0.5">
            {accounts.length}
          </Badge>
        </button>
        <span className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${amountColor}`}>
          {formatAmount(total)}
        </span>
      </div>
      {open &&
        accounts.map((acc, i) => (
          <div
            key={i}
            className="flex items-center justify-between ps-10 pe-4 py-2 text-sm border-t border-border bg-muted/20"
            data-testid={`row-insurance-${i}`}
          >
            {acc.id ? (
              <button
                type="button"
                onClick={() => window.open(`/factory/ledger-monthly/${acc.id}`, "_blank")}
                className="font-medium text-foreground hover:underline text-start flex items-center gap-1"
              >
                {acc.name.replace(/^Insurance\s*[-–]\s*/i, "")}
                <ExternalLink className="h-3 w-3 text-muted-foreground shrink-0" />
              </button>
            ) : (
              <span className="font-medium text-foreground">{acc.name.replace(/^Insurance\s*[-–]\s*/i, "")}</span>
            )}
            <span className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${amountColor}`}>
              {formatAmount(acc.value)}
            </span>
          </div>
        ))}
    </>
  );
}

export function CategoryGroup({
  category,
  accounts,
  amountColor,
  formatAmount,
  accentColor,
  groupKey,
  groupSiblings = [],
  actions,
  onFxClick,
}: {
  category: string;
  accounts: AccountItem[];
  amountColor: string;
  formatAmount: (n: number) => string;
  accentColor: string;
  groupKey?: string | null;
  groupSiblings?: string[];
  actions?: InlineOrderActions;
  onFxClick?: (side: "gain" | "loss") => void;
}) {
  const [open, setOpen] = useState(true);
  const total = accounts.reduce((s, a) => s + a.value, 0);

  const insuranceAccounts = accounts.filter((a) => /^Insurance\s*[-–]/i.test(a.name));
  const otherAccounts = accounts.filter((a) => !/^Insurance\s*[-–]/i.test(a.name));
  const accountKeys = otherAccounts.filter((a) => a.id != null).map((a) => `ledger:${a.id}`);
  const displayCount = otherAccounts.length + (insuranceAccounts.length > 0 ? 1 : 0);

  return (
    <div className="border border-border rounded-md overflow-hidden" {...inlineDrag(groupKey || null, actions)}>
      <div className="flex items-stretch bg-muted/40">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex-1 flex items-center justify-between px-4 py-2.5 hover-elevate text-sm font-semibold"
          data-testid={`button-category-${category.toLowerCase().replace(/\s+/g, "-")}`}
        >
          <div className="flex items-center gap-2">
            {open ? (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 rtl:-scale-x-100" />
            )}
            <span>{category}</span>
            <Badge variant="outline" className="text-xs font-normal">
              {displayCount}
            </Badge>
          </div>
          <FactoryFxDisplayAmount
            rows={accounts}
            book={total}
            formatAmount={formatAmount}
            className={`shrink-0 whitespace-nowrap font-mono font-bold ${accentColor}`}
          />
        </button>
        <InlineOrderButtons label={category} nodeKey={groupKey || null} siblingKeys={groupSiblings} actions={actions} />
      </div>
      {open && (
        <div className="divide-y divide-border">
          {otherAccounts.map((acc, i) => (
            <div
              key={i}
              className="flex items-center justify-between px-4 py-2 text-sm"
              data-testid={`row-account-${i}`}
              {...inlineDrag(acc.id != null ? `ledger:${acc.id}` : null, actions)}
            >
              {(acc.code === "FX_UNREALIZED_GAIN" || acc.code === "FX_UNREALIZED_LOSS") && onFxClick ? (
                <button
                  type="button"
                  onClick={() => onFxClick(acc.code === "FX_UNREALIZED_GAIN" ? "gain" : "loss")}
                  className="font-medium text-primary hover:underline text-start flex items-center gap-1"
                  data-testid={`button-factory-details-fx-history-${acc.code}`}
                >
                  {acc.name} <ExternalLink className="h-3.5 w-3.5" />
                </button>
              ) : acc.id ? (
                <button
                  type="button"
                  onClick={() => window.open(`/factory/ledger-monthly/${acc.id}`, "_blank")}
                  className="font-medium text-foreground hover:underline text-start flex items-center gap-1"
                >
                  {acc.name}
                  <ExternalLink className="h-3 w-3 text-muted-foreground shrink-0" />
                </button>
              ) : (
                <span className="font-medium text-foreground">{acc.name}</span>
              )}
              <div className="flex items-center gap-1">
                <InlineOrderButtons
                  label={acc.name}
                  nodeKey={acc.id != null ? `ledger:${acc.id}` : null}
                  siblingKeys={accountKeys}
                  actions={actions}
                />
                <FactoryFxDisplayAmount
                  rows={[acc]}
                  book={acc.value}
                  formatAmount={formatAmount}
                  className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${amountColor}`}
                />
              </div>
            </div>
          ))}
          {insuranceAccounts.length > 0 && (
            <InsuranceSubGroup accounts={insuranceAccounts} amountColor={amountColor} formatAmount={formatAmount} />
          )}
        </div>
      )}
    </div>
  );
}
