// Extracted from ./ViewEntryModal.tsx
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { DaybookEntryAmount } from "./DaybookEntryAmount";
import type { DaybookEntry } from "./types";
import { formatDaybookDescription, formatTxType } from "./daybookUtils";
import type { BaleMeta } from "@/pages/factory/daybook/types";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function ViewEntryTransactionDetailsSection({
  badgeVariant,
  badgeClass,
  entry,
  formatDisplayDate,
  isBaleRemoval,
  bales,
  hasBalesMeta,
  onClose,
  onNavigate,
}: {
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
  badgeClass: string | undefined;
  entry: DaybookEntry;
  formatDisplayDate: (d: string) => string;
  isBaleRemoval: boolean;
  bales: BaleMeta[];
  hasBalesMeta: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <DialogTitle>{t("factory-books.transactionDetails")}</DialogTitle>
          <Badge variant={badgeVariant} className={badgeClass}>
            {formatTxType(entry.txType)}
          </Badge>
        </div>
        <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div>
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{t("factory-books.description")}</p>
          <p className="text-sm font-medium">{formatDaybookDescription(entry)}</p>
        </div>
        <Amount2Section entry={entry} />
        {isBaleRemoval && bales.length === 0 && (
          <div className="rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            {t("factory-books.baleDetailsWereNot")}
          </div>
        )}
        {hasBalesMeta && bales.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">
              {isBaleRemoval ? t("factory-books.removedBales") : t("factory-books.bales2")} ({bales.length})
            </p>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {bales.map((bale) => (
                <div
                  key={bale.ref}
                  className="flex items-center justify-between rounded-md border px-3 py-2 text-sm hover-elevate cursor-pointer"
                  {...activationProps(() => {
                    onClose();
                    onNavigate(`/factory/barcode-lookup?ref=${encodeURIComponent(bale.ref)}`);
                  })}
                  data-testid={`view-bale-row-${bale.ref}`}
                >
                  <div>
                    <span className="font-mono font-medium">{bale.ref}</span>
                    <span className="text-muted-foreground ms-2 text-xs">{bale.productName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">
                      {tNode("factory-books.kg2", { weightKg: parseFloat(bale.weightKg).toFixed(1) })}
                    </span>
                    <Badge variant={bale.status === "IN_STOCK" ? "secondary" : "outline"} className="text-xs">
                      {bale.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function Amount2Section({ entry }: { entry: DaybookEntry }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="rounded-md border px-4 py-3 flex items-center justify-between gap-4">
      <div>
        <p className="text-xs text-muted-foreground">{t("factory-books.amount2")}</p>
        <DaybookEntryAmount entry={entry} />
      </div>
    </div>
  );
}
