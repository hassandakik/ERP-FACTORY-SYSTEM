// Extracted from ./AccountMigration.tsx to keep that module under the source-size cap.
import { formatFixed } from "@/lib/format";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { BookOpen, ChevronDown, ChevronUp } from "lucide-react";
import { fmtSigned, type AccountPreviewItem } from "./AccountMultiSelect";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountMigrationCatalog } from "@/i18n/catalog/account-migration";

export function AccountPreviewRow({ item }: { item: AccountPreviewItem }) {
  const { t, tNode } = useModuleTranslation(accountMigrationCatalog);
  const [expanded, setExpanded] = useState(false);
  const ob = parseFloat(item.account.openingBalance || "0");
  return (
    <div className="rounded-md border">
      <button
        className="w-full flex items-center justify-between gap-2 p-3 text-start hover-elevate"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className="font-medium truncate">{item.account.name}</span>
          <span className="font-mono text-xs text-muted-foreground shrink-0">{item.account.code}</span>
          {item.codeConflict && (
            <Badge variant="warning" className="text-xs shrink-0">
              {t("account-migration.renamed")}
            </Badge>
          )}
        </div>
        <PostedHistoricalSection item={item} expanded={expanded} />
      </button>
      {expanded && (
        <div className="px-3 pb-3 space-y-2 border-t pt-3">
          <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">{t("account-migration.debits")}</p>
              <p className="font-mono font-medium">{formatFixed(item.totalDebit)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("account-migration.credits")}</p>
              <p className="font-mono font-medium">{formatFixed(item.totalCredit)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("account-migration.openingBalance")}</p>
              <p className="font-mono font-medium">
                {ob !== 0 ? `${formatFixed(ob)} ${item.account.openingBalanceSide}` : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("account-migration.closingBalance")}</p>
              <p className="font-mono font-semibold">{fmtSigned(item.closingBalance)}</p>
            </div>
          </div>
          {item.postedEntryCount !== item.entryCount && (
            <p className="text-xs text-muted-foreground">
              {tNode("account-migration.excludedNonPosted", { value: item.entryCount - item.postedEntryCount })}
            </p>
          )}
          {item.touchedVoucherCount > 0 && (
            <p className="text-xs text-muted-foreground">
              {tNode("account-migration.vouchersMove", {
                count: Number(item.exclusiveVoucherCount),
                exclusiveVoucherCount: item.exclusiveVoucherCount,
                value:
                  item.sharedVoucherCount > 0 &&
                  t("account-migration.sharedStaySource", { sharedVoucherCount: String(item.sharedVoucherCount) }),
              })}
            </p>
          )}
          {item.codeConflict && (
            <p className="text-xs text-warning-soft-foreground">
              {tNode("account-migration.codeConflicts", {
                code: <span className="font-mono">{item.account.code}</span>,
                name: item.codeConflict.name,
                span: (
                  <span className="font-mono">{tNode("account-migration.migrated", { code: item.account.code })}</span>
                ),
              })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function PostedHistoricalSection({ item, expanded }: { item: AccountPreviewItem; expanded: boolean }) {
  const { tNode } = useModuleTranslation(accountMigrationCatalog);
  return (
    <div className="flex items-center gap-2 shrink-0">
      <span className="text-xs text-muted-foreground">
        {tNode("account-migration.postedHistorical", {
          postedEntryCount: item.postedEntryCount,
          entryCount: item.entryCount,
        })}
      </span>
      {expanded ? (
        <ChevronUp className="h-4 w-4 text-muted-foreground" />
      ) : (
        <ChevronDown className="h-4 w-4 text-muted-foreground" />
      )}
    </div>
  );
}
