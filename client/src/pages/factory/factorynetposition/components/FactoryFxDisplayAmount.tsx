import { factoryFxDisplayTotal } from "../factoryFxDisplayTotal";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function FactoryFxDisplayAmount({
  rows,
  book,
  formatAmount,
  className = "",
}: {
  rows: readonly { value: number; fxWalletCurrentUsd?: number }[];
  book: number;
  formatAmount: (amount: number) => string;
  className?: string;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const current = factoryFxDisplayTotal(rows);
  if (current === undefined) return <span className={className}>{formatAmount(book)}</span>;

  return (
    <span
      className={className}
      title={t("factory-books.atSettingsRateHistorical", { book: String(formatAmount(book)) })}
    >
      {formatAmount(current)}
    </span>
  );
}
