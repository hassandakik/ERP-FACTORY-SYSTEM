/**
 * Validate & Finalize dialog for the container loading scan page. The linked
 * proforma is reusable and never becomes a carryover cap, but the review still
 * shows how this loading compares with the proforma quantities.
 */
import { formatNumber } from "@/lib/format";
import { AlertTriangle, CheckCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";

type ProformaLine = FactoryContainerLoadingScanModel["proformaProgress"][number];
/** A proforma line, or an article that was loaded without being on the proforma. */
type ReviewRow = { line: ProformaLine } | { line: null; code: string };

const LINE_CLASS: Partial<Record<string, string>> = {
  fulfilled: "bg-success-soft",
  overloaded: "bg-warning-soft",
  short: "bg-warning-soft",
  none: "bg-destructive-soft",
};

function LineStatus({ line, tr }: { line: ProformaLine; tr: FactoryContainerLoadingScanModel["tr"] }) {
  if (line.status === "fulfilled")
    return <span className="text-success-soft-foreground font-semibold">{tr("loaded")}</span>;
  const [tone, text] =
    line.status === "overloaded"
      ? ["text-warning-soft-foreground", `${tr("overloaded")} +${line.excess}`]
      : line.status === "short"
        ? ["text-warning-soft-foreground", tr("lessLoaded")]
        : ["text-destructive-soft-foreground", tr("missing")];
  return (
    <span className={`${tone} font-semibold flex items-center justify-end gap-1`}>
      <AlertTriangle className="h-3 w-3" />
      {text}
    </span>
  );
}

function ReviewTable({ model }: { model: FactoryContainerLoadingScanModel }) {
  const { proformaProgress, extraArticles, groupedBalesMap, loadedByArticle, tr } = model;
  const rows: ReviewRow[] = [
    ...proformaProgress.map((line) => ({ line })),
    ...extraArticles.map((code) => ({ line: null, code })),
  ];
  const quantity = (id: string, header: string, value: (line: ProformaLine) => number): DataTableColumn<ReviewRow> => ({
    id,
    header,
    numeric: true,
    className: (row) => (row.line ? "font-mono text-sm" : "font-mono text-sm text-muted-foreground"),
    cell: (row) => (row.line ? value(row.line) : "—"),
  });
  return (
    <div className="max-h-[340px] overflow-y-auto rounded-xl border max-sm:max-h-none max-sm:overflow-visible">
      <DataTable
        columns={[
          {
            id: "article",
            header: `${tr("article")} / ${tr("product")}`,
            className: "text-sm",
            cell: (row) => {
              const name = row.line ? row.line.productName : groupedBalesMap[row.code]?.baleName;
              return (
                <>
                  <div className="font-mono text-xs">{row.line ? row.line.articleCode : row.code}</div>
                  {name && <div className="text-muted-foreground text-xs">{name}</div>}
                  {!row.line && <div className="text-muted-foreground text-xs">{tr("notOnProformaAllowed")}</div>}
                </>
              );
            },
          },
          quantity("proforma", tr("proforma"), (line) => line.quantity),
          {
            id: "loaded",
            header: tr("loadedKpi"),
            numeric: true,
            className: (row) => (row.line ? "font-mono text-sm" : "font-mono text-sm font-semibold"),
            cell: (row) => (row.line ? row.line.totalLoaded : loadedByArticle[row.code]),
          },
          quantity("remaining", tr("remaining"), (line) => line.remaining),
          {
            id: "status",
            header: tr("status"),
            align: "end",
            className: "text-sm",
            cell: (row) =>
              row.line ? (
                <LineStatus line={row.line} tr={tr} />
              ) : (
                <Badge variant="outline" className="text-xs text-muted-foreground">
                  {tr("notOnProformaAllowed")}
                </Badge>
              ),
          },
        ]}
        rows={rows}
        rowKey={(row) => (row.line ? row.line.id : row.code)}
        rowProps={(row) => ({ className: row.line ? LINE_CLASS[row.line.status] : "bg-muted/20" })}
      />
    </div>
  );
}

function ReviewTotals({ model }: { model: FactoryContainerLoadingScanModel }) {
  const { proformaProgress, extraArticles, bales, totalWeight } = model;
  const loaded = proformaProgress.filter((line) => line.status === "fulfilled").length;
  const overloaded = proformaProgress.filter((line) => line.status === "overloaded").length;
  const lessLoaded = proformaProgress.filter((line) => line.status === "short").length;
  const missing = proformaProgress.filter((line) => line.status === "none").length;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 gap-y-1 rounded-xl border bg-muted/20 px-3 py-2.5 text-sm">
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-success-soft-foreground font-medium">
          {loaded} {model.tr("loaded").toLowerCase()}
        </span>
        {overloaded > 0 && (
          <span className="text-warning-soft-foreground font-medium">
            {overloaded} {model.tr("overloaded").toLowerCase()}
          </span>
        )}
        {lessLoaded > 0 && (
          <span className="text-warning-soft-foreground font-medium">
            {lessLoaded} {model.tr("lessLoaded").toLowerCase()}
          </span>
        )}
        {missing > 0 && (
          <span className="text-destructive-soft-foreground font-medium">
            {missing} {model.tr("missing").toLowerCase()}
          </span>
        )}
        {extraArticles.length > 0 && (
          <span className="text-muted-foreground font-medium">
            {extraArticles.length} {model.tr("notOnProformaAllowed").toLowerCase()}
          </span>
        )}
      </div>
      <span className="text-muted-foreground">
        {bales.length} {model.tr("balesLower")} · {formatNumber(totalWeight)} {model.tr("kgUnit")}
      </span>
    </div>
  );
}

export function FinalizeLoadingDialog({ model }: { model: FactoryContainerLoadingScanModel }) {
  const { linkedProforma, proformaProgress, bales, totalWeight, finalizeMutation } = model;
  const hasProformaReview = !!linkedProforma && proformaProgress.length > 0;
  const hasRemaining = hasProformaReview && proformaProgress.some((line) => line.remaining > 0);
  const previousLoadingDate = model.orderDetail?.loadingFinalizedAt?.slice(0, 10);
  // Reopened loadings display their old date by default. Only an explicit
  // change allows the server to replace that previously confirmed date.
  const overrideLoadingDate = !!previousLoadingDate && model.finalizeDate !== previousLoadingDate;
  const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(model.finalizeDate);
  return (
    <Dialog open={model.showFinalizeDialog} onOpenChange={model.setShowFinalizeDialog}>
      <DialogContent className="max-w-2xl rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg">{model.tr("validateLoading")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {hasProformaReview ? (
            <>
              <p className="text-sm text-muted-foreground">{model.tr("reviewReusableProforma")}</p>
              <ReviewTable model={model} />
              <ReviewTotals model={model} />
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{model.tr("completeSendVerification")}</p>
              <div className="space-y-1 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span>{model.tr("totalBales")}</span>
                  <span className="font-mono font-semibold" data-testid="text-dialog-total-bales">
                    {bales.length}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>{model.tr("totalWeight")}</span>
                  <span className="font-mono font-semibold" data-testid="text-dialog-total-weight">
                    {formatNumber(totalWeight)} {model.tr("kgUnit")}
                  </span>
                </div>
              </div>
            </>
          )}
          <div className="space-y-1">
            <label htmlFor="finalize-loading-date" className="text-sm font-medium">
              {model.tr("loadingDate")}
            </label>
            <input
              id="finalize-loading-date"
              type="date"
              value={model.finalizeDate}
              onChange={(e) => model.setFinalizeDate(e.target.value)}
              className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
              data-testid="input-finalize-date"
            />
          </div>
          {hasRemaining && (
            <p className="text-sm text-muted-foreground" data-testid="text-next-loading-remaining">
              {model.tr("remainingOnlyNextLoadingHint")}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => model.setShowFinalizeDialog(false)}
              data-testid="button-cancel-finalize"
            >
              {model.tr("cancel")}
            </Button>
            <Button
              onClick={() => finalizeMutation.mutate({ txDate: model.finalizeDate, overrideLoadingDate })}
              disabled={finalizeMutation.isPending || !hasValidDate}
              data-testid="button-confirm-finalize"
            >
              <CheckCircle className="me-2 h-4 w-4" />
              {finalizeMutation.isPending ? model.tr("finalizing") : model.tr("finalizeOnly")}
            </Button>
            {hasRemaining && (
              <Button
                variant="secondary"
                onClick={() =>
                  finalizeMutation.mutate({ txDate: model.finalizeDate, overrideLoadingDate, createNextLoading: true })
                }
                disabled={finalizeMutation.isPending || !hasValidDate}
                data-testid="button-finalize-open-next-loading"
              >
                {finalizeMutation.isPending ? model.tr("finalizing") : model.tr("finalizeOpenNextLoading")}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
