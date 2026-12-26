import { Badge } from "@/components/ui/badge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

/**
 * The ledger / not-yet-in-the-ledger split of a factory customer's combined
 * balance (accounting audit wave 10). The combined figure stays the page's
 * main balance; this line shows what the ledger holds and what is not in it yet.
 */
export interface LedgerSplitFields {
  ledgerBalance?: number;
  ledgerBalanceSide?: string;
  /** Debit positive. */
  notInLedgerTotal?: number;
}

/** A statement row's flag: the amount is not in the ledger (listed for information). */
export interface NotInLedgerRowFields {
  notInLedger?: boolean;
  notInLedgerLabel?: string | null;
}

export function BalanceSplit({
  split,
  format,
  testId,
}: {
  split: LedgerSplitFields;
  format: (value: number) => string;
  testId: string;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { ledgerBalance, ledgerBalanceSide, notInLedgerTotal } = split;
  if (notInLedgerTotal === undefined || Math.abs(notInLedgerTotal) <= 0.005) return null;
  return (
    <span className="block text-xs text-muted-foreground font-normal mt-1" data-testid={testId}>
      <span>{t("factory-sales.ledger")}</span> {format(ledgerBalance ?? 0)} {ledgerBalanceSide} ·{" "}
      <span>{t("factory-sales.notYetInThe")}</span> {format(Math.abs(notInLedgerTotal))}{" "}
      {notInLedgerTotal < 0 ? t("factory-sales.cr") : t("factory-sales.dr")}
    </span>
  );
}

/** Marks a statement row whose amount is not in the ledger. */
export function NotInLedgerBadge({ label, testId }: { label?: string | null; testId: string }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Badge variant="secondary" className="text-xs" title={label ?? undefined} data-testid={testId}>
      {t("factory-sales.notYetInThe")}
    </Badge>
  );
}
