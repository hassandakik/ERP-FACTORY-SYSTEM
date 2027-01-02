import { ChevronDown, ChevronRight } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { drCrClass } from "@/lib/balanceSide";
import { formatPercent } from "@/lib/format";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";
import { formatSignedSmartCurrency } from "../accountMath";
import type { AccountLine } from "../useAccountLines";

/** A row that is not an account and opens nothing, such as a stock adjustment. */
export interface AdjustmentLine extends Pick<AccountLine, "key" | "testId" | "name" | "balance"> {
  onOpen?: undefined;
}

type Line = AccountLine | AdjustmentLine;

/** Red below zero, plain otherwise. */
export const negativeColor = (amount: number) => (amount < 0 ? "text-destructive-soft-foreground" : "");

function LineName({ line, childClassName }: { line: Line; childClassName: string }) {
  if (!line.onOpen) return <>{line.name}</>;
  if (line.depth > 0 && !line.hasChildren) return <span className={childClassName}>{line.name}</span>;
  return (
    <span className="flex items-center gap-2">
      {line.hasChildren && (
        <span className="text-muted-foreground">
          {line.expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
        </span>
      )}
      <span className={line.hasChildren ? "font-semibold" : "hover:underline"}>{line.name}</span>
    </span>
  );
}

/** Children sit further in than their group. */
function indent(line: Line) {
  if (!line.onOpen || line.depth === 0) return undefined;
  return line.depth === 1 ? "2rem" : `${(line.depth + 1) * 1.25}rem`;
}

/** Accounts and their balances, groups opening in place, with the section total underneath. */
export function AccountLinesTable({
  lines,
  balanceHeading,
  total,
  totalLabel,
  emptyMessage,
  childClassName = "hover:underline",
  showShare = false,
}: {
  lines: Line[];
  balanceHeading: string;
  total: number;
  totalLabel: string;
  emptyMessage?: string;
  childClassName?: string;
  /** Adds each account's part of the total. Left out when balances pull both ways, where a part has no meaning. */
  showShare?: boolean;
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const sameSide = lines.every((line) => line.balance * total >= 0);
  const share = (amount: number) => formatPercent((amount / total) * 100, { maximumFractionDigits: 1 });
  return (
    <div className="table-responsive">
      <DataTable
        rows={lines}
        rowKey={(line) => line.key}
        emptyMessage={emptyMessage}
        footerWhenEmpty
        rowProps={(line) => ({
          "data-testid": line.testId,
          ...(line.onOpen && {
            className: "hover-elevate cursor-pointer",
            ...activationProps(line.onOpen, { role: null }),
          }),
        })}
        columns={[
          {
            id: "account",
            header: t("analytics.accountName"),
            className: "text-sm font-semibold",
            cellProps: (line) => ({ style: { paddingInlineStart: indent(line) } }),
            cell: (line) => <LineName line={line} childClassName={childClassName} />,
            footer: totalLabel,
            footerClassName: "font-semibold",
          },
          showShare &&
            total !== 0 &&
            sameSide && {
              id: "share",
              header: t("analytics.share"),
              numeric: true,
              className: "text-sm",
              cell: (line) => share(line.balance),
              footer: share(total),
            },
          {
            id: "balance",
            header: balanceHeading,
            numeric: true,
            className: (line) => `text-sm font-semibold ${drCrClass(line.balance < 0 ? "Cr" : "Dr")}`,
            cell: (line) => formatSignedSmartCurrency(line.balance),
            footer: formatSignedSmartCurrency(total),
            footerClassName: `font-bold ${negativeColor(total)}`,
          },
        ]}
      />
    </div>
  );
}
