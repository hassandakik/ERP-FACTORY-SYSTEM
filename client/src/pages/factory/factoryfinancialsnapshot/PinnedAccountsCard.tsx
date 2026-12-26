/** A snapshot card for accounts people pin themselves: its net, the accounts behind it, and adding or removing them. */
import { ChevronDown, ChevronUp, ExternalLink, Plus, X, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { FactoryFinancialSnapshotPageModel } from "./FactoryFinancialSnapshotPageModel";
import type { PinnedGroup } from "./financialSnapshotTotals";
import type { CardKey } from "./types";
import { usd } from "./utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

interface PinnedAccountsCardProps {
  m: FactoryFinancialSnapshotPageModel;
  cardKey: CardKey;
  group: PinnedGroup;
  icon: LucideIcon;
  title: string;
  empty: string;
  /** What the net means, beside the number of accounts. */
  hint?: string;
  /** Show the net with its sign; otherwise the hint says which way it runs. */
  signed?: boolean;
  tone: (balance: number) => string;
  expanded: boolean;
  onToggle: () => void;
}

export function PinnedAccountsCard(props: PinnedAccountsCardProps) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const { m, cardKey, group, icon: Icon, title, empty, hint, signed = false, tone, expanded, onToggle } = props;
  const count = group.list.length;
  return (
    <Card data-testid={`kpi-card-${cardKey}`}>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <button
            className="flex-1 flex items-start gap-3 text-start min-w-0"
            onClick={onToggle}
            aria-expanded={expanded}
            data-testid={`button-expand-${cardKey}`}
          >
            <div className={`mt-0.5 p-2 rounded-md bg-muted shrink-0 ${tone(group.net)}`}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted-foreground font-medium">{title}</p>
              <p
                className={`text-lg font-semibold font-mono mt-0.5 ${tone(group.net)}`}
                data-testid={`value-${cardKey}`}
              >
                {count === 0 ? (
                  <span className="text-sm font-normal text-muted-foreground">
                    {t("factory-books.noAccountsSelected")}
                  </span>
                ) : (
                  usd(signed ? group.net : Math.abs(group.net))
                )}
              </p>
              {count > 0 && <PinnedCount count={count} hint={hint} />}
            </div>
            <div className="mt-1 text-muted-foreground shrink-0">
              {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </div>
          </button>
          {m.canChangeExistingRecords && (
            <Button
              aria-label={t("factory-books.add")}
              size="icon"
              variant="ghost"
              className="shrink-0 mt-0.5"
              onClick={() => {
                m.setPickerFor(cardKey);
                m.setPickerSearch("");
              }}
              data-testid={`button-add-${cardKey}-account`}
            >
              <Plus className="h-4 w-4" />
            </Button>
          )}
        </div>
        {expanded && count > 0 && <PinnedAccountRows m={m} cardKey={cardKey} group={group} tone={tone} />}
        {expanded && count === 0 && (
          <p className="mt-3 pt-3 border-t text-xs text-muted-foreground text-center">{empty}</p>
        )}
      </CardContent>
    </Card>
  );
}

function PinnedCount({ count, hint }: { count: number; hint?: string }) {
  const { tNode } = useModuleTranslation(factoryBooksCatalog);
  return (
    <p className="text-xs text-muted-foreground mt-0.5">
      {tNode("factory-books.accounts", { count: Number(count), count2: count, hint: hint && ` · ${hint}` })}
    </p>
  );
}

function PinnedAccountRows({
  m,
  cardKey,
  group,
  tone,
}: Pick<PinnedAccountsCardProps, "m" | "cardKey" | "group" | "tone">) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const endDate = m.netPosition?.asOf ? `&endDate=${m.netPosition.asOf}` : "";
  return (
    <div className="mt-3 pt-3 border-t space-y-1">
      {group.list.map((acct) => (
        <div
          key={acct.pinId}
          className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md group"
          data-testid={`row-${cardKey}-${acct.pinId}`}
        >
          <button
            className="flex items-center gap-1.5 min-w-0 text-start hover-elevate rounded-sm flex-1 py-0.5 px-1"
            // A line without an account of its own (stock, advances) has no statement to open.
            disabled={acct.id === null}
            onClick={() => m.navigate(`/factory/accounts?accountId=${acct.id}&accountType=ledger${endDate}`)}
          >
            {acct.id !== null && (
              <ExternalLink className="h-3 w-3 text-muted-foreground shrink-0 opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity" />
            )}
            <span className="text-sm text-foreground truncate">{acct.name}</span>
            {acct.code && <span className="text-xs text-muted-foreground shrink-0">{acct.code}</span>}
          </button>
          <div className="flex items-center gap-1 shrink-0">
            <span className={`text-sm font-mono font-medium ${tone(acct.signedBalance)}`}>
              {usd(acct.signedBalance)}
            </span>
            {m.canChangeExistingRecords && (
              <Button
                aria-label={t("factory-books.remove")}
                size="icon"
                variant="ghost"
                className="h-6 w-6 opacity-0 group-hover:opacity-100 touch:opacity-100 focus-visible:opacity-100 transition-opacity"
                onClick={() => m.removeAccountMutation.mutate({ type: cardKey, accountId: acct.pinId })}
                disabled={m.removeAccountMutation.isPending}
              >
                <X className="h-3 w-3" />
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
