// Extracted from ./ViewEntryModal.tsx
import { LoadingState } from "@/components/ui/page-state";
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { DaybookEntryAmount } from "./DaybookEntryAmount";
import type { DaybookEntry } from "./types";
import { OpenContainerButton } from "./entry-views/OpenContainerButton";
import type { ContainerDetail } from "@/pages/factory/daybook/entry-views/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function ViewEntryOffloadRawStockSection({
  badgeVariant,
  badgeClass,
  formatDisplayDate,
  entry,
  c,
  metaContainerId,
  onClose,
  onNavigate,
}: {
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
  badgeClass: string | undefined;
  formatDisplayDate: (d: string) => string;
  entry: DaybookEntry;
  c: ContainerDetail | undefined;
  metaContainerId: number | undefined;
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  return (
    <>
      <DialogHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <DialogTitle>{t("factory-books.offloadRawStock")}</DialogTitle>
          <Badge variant={badgeVariant} className={badgeClass}>
            {t("factory-books.offloadRawStock")}
          </Badge>
        </div>
        <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="rounded-md border p-4 space-y-2">
          {!c && metaContainerId ? (
            <LoadingState
              title={t("factory-books.loadingContainerDetails")}
              className="min-h-0 border-0 bg-transparent p-0 sm:p-0"
            />
          ) : c ? (
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div>
                <p className="font-semibold text-base">{c.supplierName || t("factory-books.unknownSupplier")}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {tNode("factory-books.container", {
                    containerNumber: <span className="font-mono">{c.containerNumber}</span>,
                  })}
                </p>
                {c.origin && (
                  <p className="text-xs text-muted-foreground">{tNode("factory-books.origin", { origin: c.origin })}</p>
                )}
              </div>
              <OpenContainerButton containerId={metaContainerId} onClose={onClose} onNavigate={onNavigate} />
            </div>
          ) : null}
        </div>
        <div className="rounded-md border px-4 py-3 space-y-1">
          <p className="text-xs text-muted-foreground">{t("factory-books.amount2")}</p>
          <DaybookEntryAmount entry={entry} />
          {entry.description && <p className="text-sm text-muted-foreground mt-1">{entry.description}</p>}
        </div>
      </div>
    </>
  );
}
