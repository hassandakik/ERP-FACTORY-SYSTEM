import type { Dispatch, SetStateAction } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ChevronDown, ChevronUp, GitBranch, Trash2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatNumber } from "@/lib/formatNumber";
import type { StockTransferRevision } from "../stocktransferorder/types";
import { confirmAction } from "@/components/ConfirmHost";
import { RevisionHistoryLines } from "./RevisionHistoryLines";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

type RevisionHistoryPanelProps = {
  editVoucherId: number | null;
  transferId: number | undefined;
  revisions: StockTransferRevision[];
  revisionsExpanded: boolean;
  setRevisionsExpanded: Dispatch<SetStateAction<boolean>>;
};

async function setRevisionOptional(revisionId: number, transferId: number, checked: boolean) {
  try {
    await apiRequest("PATCH", `/api/stock-transfer-revisions/${revisionId}/optional`, {
      optional: checked,
    });
  } finally {
    void queryClient.invalidateQueries({
      queryKey: [API.stockTransfers.root.path, transferId, "revisions"],
    });
  }
}

async function deleteRevision(revision: StockTransferRevision, transferId: number) {
  if (
    !(await confirmAction({
      title: stockTransferOrderText("stock-transfer-order.deleteRevThisCannot", {
        revisionNumber: revision.revisionNumber,
      }),
      tone: "destructive",
    }))
  )
    return;
  await apiRequest("DELETE", `/api/stock-transfer-revisions/${revision.id}`);
  void queryClient.invalidateQueries({
    queryKey: [API.stockTransfers.root.path, transferId, "revisions"],
  });
}

export function RevisionHistoryPanel({
  editVoucherId,
  transferId,
  revisions,
  revisionsExpanded,
  setRevisionsExpanded,
}: RevisionHistoryPanelProps) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  if (!editVoucherId || !transferId) return null;

  return (
    <Card>
      <CardHeader
        className="p-4 sm:p-5 cursor-pointer select-none"
        onClick={() => setRevisionsExpanded((value) => !value)}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">{t("stock-transfer-order.revisionHistory")}</CardTitle>
            {revisions.length > 0 && (
              <Badge variant="secondary" className="ms-1">
                {revisions.length}
              </Badge>
            )}
          </div>
          {revisionsExpanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </CardHeader>

      {revisionsExpanded && (
        <CardContent className="pt-0 space-y-4">
          {revisions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {t("stock-transfer-order.noRevisionsYetUse")}
            </p>
          ) : (
            revisions.map((revision) => (
              <div key={revision.id} className="border rounded-md overflow-hidden">
                <div className="flex items-center justify-between gap-3 p-3 bg-muted/40 flex-wrap">
                  <RevisionHeading revision={revision} />
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground">{t("stock-transfer-order.referenceOnly2")}</span>
                      <Switch
                        aria-label={t("stock-transfer-order.referenceOnly")}
                        checked={revision.optional}
                        onCheckedChange={voidAsync((checked) => setRevisionOptional(revision.id, transferId, checked))}
                        data-testid={`switch-revision-optional-${revision.id}`}
                      />
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      aria-label={t("stock-transfer-order.delete")}
                      onClick={voidAsync(() => deleteRevision(revision, transferId))}
                      data-testid={`button-delete-revision-${revision.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {revision.items && revision.items.length > 0 && (
                  <RevisionHistoryLines
                    rows={revision.items}
                    scope={JSON.stringify([transferId, revision.id])}
                    readOnly={revision.status ? revision.status !== "pending" : !revision.optional}
                    formatNumber={formatNumber}
                  />
                )}
              </div>
            ))
          )}
        </CardContent>
      )}
    </Card>
  );
}

function RevisionHeading({ revision }: { revision: StockTransferRevision }) {
  const { tNode, t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Badge variant={revision.optional ? "secondary" : "default"}>
        {tNode("stock-transfer-order.rev", { revisionNumber: revision.revisionNumber })}
      </Badge>
      {revision.optional && (
        <Badge variant="outline" className="text-xs">
          {t("stock-transfer-order.referenceOnly")}
        </Badge>
      )}
      <span className="text-xs text-muted-foreground">
        {revision.revisionDate ? new Date(revision.revisionDate).toLocaleDateString() : ""}
      </span>
      {revision.note && <span className="text-xs italic text-muted-foreground">"{revision.note}"</span>}
    </div>
  );
}
