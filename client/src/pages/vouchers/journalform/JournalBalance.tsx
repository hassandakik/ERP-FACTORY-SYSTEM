import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

/** An account balance with its side, debit positive; a dash when the balance is not known. */
export function JournalBalance({
  balance,
  formatAmount,
}: {
  balance: number | undefined;
  formatAmount: (amount: number) => string;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  if (balance === undefined) return <span className="font-mono text-muted-foreground">—</span>;
  return (
    <span
      className={cn("font-mono", balance >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground")}
    >
      {formatAmount(Math.abs(balance))} {balance >= 0 ? t("vouchers.dr") : t("vouchers.cr")}
    </span>
  );
}
