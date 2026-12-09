// Extracted from ./EditableTransferDetail.tsx: the saved revisions of a transfer order.
import { CheckCircle2, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { TransferDetail } from "../types";
import { fmtQty, formatDateTime } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function TransferRevisionHistory({ revisions }: { revisions: TransferDetail["revisions"] }) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  return (
    <div className="space-y-2 pb-4">
      <div className="flex items-center gap-2">
        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {t("pos.transferRevisionHistory.revisionHistory")}
        </span>
      </div>
      {revisions.map((rev) => {
        const revLocName = rev.items[0]?.sourceLocationName ?? null;
        return (
          <Card key={rev.id} data-testid={`card-revision-${rev.id}`}>
            <CardContent className="pt-3 pb-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold">
                    {tNode("pos.transferRevisionHistory.revision", { revisionNumber: rev.revisionNumber })}
                  </span>
                  {revLocName && (
                    <span className="text-xs text-muted-foreground">
                      {t("pos.transferRevisionHistory.from")}{" "}
                      <span className="font-medium text-foreground">{revLocName}</span>
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">{formatDateTime(rev.createdAt)}</span>
                </div>
                {rev.optional ? (
                  <Badge variant="outline" className="text-xs" data-testid={`badge-pending-${rev.id}`}>
                    {t("pos.transferRevisionHistory.pendingAdminReview")}
                  </Badge>
                ) : (
                  <Badge variant="default" className="text-xs" data-testid={`badge-approved-${rev.id}`}>
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    {t("pos.transferRevisionHistory.approved")}
                  </Badge>
                )}
              </div>
              {rev.note && <p className="text-xs text-muted-foreground italic">{rev.note}</p>}
              <div className="rounded-md border overflow-hidden">
                <div className="grid grid-cols-[1fr_auto_auto_auto] bg-muted/30 border-b px-3 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide gap-x-4">
                  <span>{t("pos.transferRevisionHistory.item")}</span>
                  <span className="text-right">{t("pos.transferRevisionHistory.was")}</span>
                  <span className="text-right">{t("pos.transferRevisionHistory.now")}</span>
                  <span className="text-right">{t("pos.transferRevisionHistory.change")}</span>
                </div>
                <TransferRevisionItems items={rev.items} revisionId={rev.id} />
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function TransferRevisionItems({
  items,
  revisionId,
}: {
  items: TransferDetail["revisions"][number]["items"];
  revisionId: number;
}) {
  return (
    <>
      {items
        .filter((ri) => parseFloat(ri.delta) !== 0)
        .map((ri, i) => {
          const delta = parseFloat(ri.delta);
          return (
            <div
              key={i}
              className="grid grid-cols-[1fr_auto_auto_auto] items-center px-3 py-2 text-xs gap-x-4 bg-card border-b last:border-b-0"
              data-testid={`text-rev-item-${revisionId}-${i}`}
            >
              <span className="font-medium">{ri.stockItemName}</span>
              <span className="font-mono text-right text-muted-foreground">{fmtQty(ri.originalQuantity)}</span>
              <span className="font-mono font-semibold text-right">{fmtQty(ri.newQuantity)}</span>
              <span
                className={cn(
                  "font-mono font-semibold text-right",
                  delta > 0 ? "text-green-600 dark:text-green-400" : "text-destructive"
                )}
              >
                {delta > 0 ? "+" : ""}
                {fmtQty(ri.delta)}
              </span>
            </div>
          );
        })}
    </>
  );
}
