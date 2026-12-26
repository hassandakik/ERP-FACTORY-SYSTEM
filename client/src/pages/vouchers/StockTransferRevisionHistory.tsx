import { format } from "date-fns";
import { GitBranch, History, ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { TransferRevision } from "./stock-transfer-form/transferFormTypes";
import { RevisionHistoryLines } from "../stock-transfer-order/RevisionHistoryLines";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";

type RevisionStatus = NonNullable<TransferRevision["status"]>;

function revisionStatus(revision: TransferRevision): RevisionStatus {
  return revision.status ?? (revision.optional ? "pending" : "approved");
}

function revisionStatusLabel(status: RevisionStatus): string {
  return status === "pending"
    ? vouchersText("vouchers.pendingReview")
    : status === "approved"
      ? vouchersText("vouchers.approved")
      : status === "rejected"
        ? vouchersText("vouchers.rejected")
        : status === "superseded"
          ? vouchersText("vouchers.superseded")
          : vouchersText("vouchers.cancelled");
}

function revisionStatusVariant(status: RevisionStatus): "default" | "secondary" | "destructive" | "outline" {
  if (status === "approved") return "default";
  if (status === "rejected" || status === "cancelled") return "destructive";
  if (status === "pending") return "secondary";
  return "outline";
}

interface StockTransferRevisionHistoryProps {
  voucherIdToEdit: number | null;
  stableTransferId: number | null;
  transferRevisions: TransferRevision[];
  transferRevisionsExpanded: boolean;
  setTransferRevisionsExpanded: (val: boolean | ((v: boolean) => boolean)) => void;
  setApproveRevisionTarget: (rev: TransferRevision) => void;
  formatNumber: (num: number, decimals?: number) => string;
}

/**
 * The stock transfer form's revision history. Revisions are immutable: a pending
 * one is approved (or rejected) through ApproveRevisionDialog; there is no
 * reference-only toggle any more (the server answers 409 to it).
 */
export function StockTransferRevisionHistory({
  voucherIdToEdit,
  stableTransferId,
  transferRevisions,
  transferRevisionsExpanded,
  setTransferRevisionsExpanded,
  setApproveRevisionTarget,
  formatNumber,
}: StockTransferRevisionHistoryProps) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  if (!voucherIdToEdit || !stableTransferId) return null;

  return (
    <div className="mt-4 border rounded-xl overflow-hidden">
      <button
        type="button"
        className="w-full flex items-center justify-between gap-2 px-4 py-3 bg-muted/40 hover:bg-muted/60 transition-colors text-start cursor-pointer select-none"
        onClick={() => setTransferRevisionsExpanded((v: boolean) => !v)}
      >
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold">{t("vouchers.revisionHistory")}</span>
          {transferRevisions.length > 0 && (
            <Badge variant="secondary" className="ms-1 text-xs no-default-active-elevate">
              {transferRevisions.length}
            </Badge>
          )}
        </div>
        {transferRevisionsExpanded ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        )}
      </button>
      {transferRevisionsExpanded && (
        <div className="p-4 space-y-4">
          {transferRevisions.length === 0 ? (
            <EmptyState
              icon={History}
              title={t("vouchers.noRevisionsYet")}
              description={t("vouchers.useSaveAsRevision")}
            />
          ) : (
            transferRevisions.map((rev) => (
              <div key={rev.id} className="border rounded-md overflow-hidden">
                {revisionStatus(rev) === "pending" && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 status-warning border-b">
                    <span className="text-xs font-medium">{t("vouchers.pendingPosAdjustmentAwaiting")}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      onClick={() => setApproveRevisionTarget(rev)}
                      data-testid={`button-approve-revision-${rev.id}`}
                    >
                      {t("vouchers.approve")}
                    </Button>
                  </div>
                )}
                <RevisionHeading rev={rev} />
                {rev.rejectionReason && (
                  <div className="px-3 py-2 text-xs text-destructive border-t bg-destructive/5">
                    {tNode("vouchers.reason", { rejectionReason: rev.rejectionReason })}
                  </div>
                )}
                {rev.items && rev.items.length > 0 && (
                  <RevisionHistoryLines
                    rows={
                      revisionStatus(rev) === "pending"
                        ? rev.items
                        : rev.items.filter((item) => parseFloat(item.delta ?? "0") !== 0)
                    }
                    scope={JSON.stringify([stableTransferId, rev.id])}
                    readOnly={revisionStatus(rev) !== "pending"}
                    formatNumber={formatNumber}
                  />
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function RevisionHeading({ rev }: { rev: TransferRevision }) {
  const { tNode, t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="flex items-center justify-between gap-3 p-3 bg-muted/40 flex-wrap">
      <div className="flex items-center gap-2 flex-wrap">
        <Badge variant={revisionStatusVariant(revisionStatus(rev))}>
          {tNode("vouchers.rev", { revisionNumber: rev.revisionNumber })}
        </Badge>
        <Badge variant={revisionStatusVariant(revisionStatus(rev))} className="text-xs">
          {revisionStatusLabel(revisionStatus(rev))}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {rev.revisionDate ? format(new Date(rev.revisionDate), "yyyy-MM-dd") : ""}
        </span>
        {rev.note && <span className="text-xs italic text-muted-foreground">"{rev.note}"</span>}
      </div>
      <div className="text-xs text-muted-foreground text-end">
        <div>
          {rev.sourceLocationName || rev.items?.[0]?.sourceLocationName || t("vouchers.unknown")}
          {" → "}
          {rev.destinationLocationName || t("vouchers.unknown")}
        </div>
        {rev.reviewedAt && (
          <div>{tNode("vouchers.reviewed", { value: format(new Date(rev.reviewedAt), "yyyy-MM-dd") })}</div>
        )}
      </div>
    </div>
  );
}
