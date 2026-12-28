// Extracted from ./LinkedTradesEditor.tsx to keep that module under the source-size cap.
import type { TradeLine } from "@/pages/intercompany/useLinkedTradesEditorContentStateHelpers";
import type { EditableLine } from "@/pages/intercompany/useLinkedTradesEditorContentStateHelpers";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { DataTableColumn } from "@/components/ui/data-table";
import { formatUsd } from "@/lib/moneyDisplay";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/data-table";

import { useLinkedTradesEditorContentState } from "./useLinkedTradesEditorContentState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog, intercompanyText } from "@/i18n/catalog/intercompany";
import { sumRows } from "@/lib/sumRows";

type LinkedTradesEditorContentRow = { line: TradeLine; edited: EditableLine | undefined };

export { RedistributeInvoiceCard } from "./RedistributeInvoiceCard";

function linkedTradesEditorContentCardSectionColumns({
  setRows,
  viewAmount,
}: {
  setRows: Dispatch<SetStateAction<EditableLine[]>>;
  viewAmount: (amount: string | number) => string;
}): DataTableColumn<LinkedTradesEditorContentRow>[] {
  return [
    { id: "originalPo", header: intercompanyText("intercompany.originalPo"), cell: ({ line }) => line.sourcePoNumber },
    {
      id: "itemDescription",
      header: intercompanyText("intercompany.itemDescription"),
      cell: ({ line, edited }) => (
        <Input
          aria-label={intercompanyText("intercompany.descriptionForSourceponumberLineLinelinkid", {
            sourcePoNumber: line.sourcePoNumber,
            lineLinkId: line.lineLinkId,
          })}
          value={edited?.itemName ?? line.itemName}
          onChange={(e) =>
            setRows((old) =>
              old.map((row) => (row.lineLinkId === line.lineLinkId ? { ...row, itemName: e.target.value } : row))
            )
          }
        />
      ),
    },
    {
      id: "quantity",
      header: intercompanyText("intercompany.quantity"),
      headerClassName: "text-end",
      cell: ({ line, edited }) => (
        <Input
          aria-label={intercompanyText("intercompany.quantityForLineLinelinkid", { lineLinkId: line.lineLinkId })}
          value={edited?.quantity ?? line.quantity}
          inputMode="decimal"
          className="text-end tabular-nums"
          onChange={(e) =>
            setRows((old) =>
              old.map((row) => (row.lineLinkId === line.lineLinkId ? { ...row, quantity: e.target.value } : row))
            )
          }
        />
      ),
    },
    {
      id: "rateUsd",
      header: intercompanyText("intercompany.rateUsd"),
      headerClassName: "text-end",
      cell: ({ line, edited }) => (
        <Input
          aria-label={intercompanyText("intercompany.rateForLineLinelinkid", { lineLinkId: line.lineLinkId })}
          value={edited?.rate ?? line.rate}
          inputMode="decimal"
          className="text-end tabular-nums"
          onChange={(e) =>
            setRows((old) =>
              old.map((row) => (row.lineLinkId === line.lineLinkId ? { ...row, rate: e.target.value } : row))
            )
          }
        />
      ),
    },
    {
      id: "lineTotalView",
      header: intercompanyText("intercompany.lineTotalView"),
      numeric: true,
      cellProps: ({ line }) => ({ title: formatUsd(line.lineTotal || 0) }),
      cell: ({ line }) => viewAmount(line.lineTotal || 0),
      total: (rows) => viewAmount(sumRows(rows, ({ line }) => line.lineTotal)),
    },
  ];
}

export function LinkedTradesEditorContentCardSection({
  copy,
  detail,
  editMutation,
  editTrades,
  embedded,
  list,
  postingDate,
  reason,
  rows,
  selected,
  setPostingDate,
  setReason,
  setRows,
  setSelected,
  validScopedSelection,
}: Pick<
  ReturnType<typeof useLinkedTradesEditorContentState>,
  | "copy"
  | "detail"
  | "editMutation"
  | "editTrades"
  | "embedded"
  | "list"
  | "postingDate"
  | "reason"
  | "rows"
  | "selected"
  | "setPostingDate"
  | "setReason"
  | "setRows"
  | "setSelected"
  | "validScopedSelection"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(intercompanyCatalog);
  const projection = useUsdReportProjection();
  const viewAmount = (amount: string | number) => formatProjectedUsd(projection, amount);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{mt("intercompany.linkedPurchaseOrders")}</CardTitle>
        <CardDescription>{mt("intercompany.chooseAContainerIn")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {list.isLoading && <LoadingState title={mt("intercompany.loadingLinkedContainers")} />}
        {list.isError && (
          <ErrorState
            title={mt("intercompany.couldNotLoadLinked")}
            description={list.data ? mt("intercompany.showingTheLastLoaded2") : list.error?.message}
            actionLabel={mt("intercompany.retry")}
            onAction={() => void list.refetch()}
            actionPending={list.isFetching}
          />
        )}
        {list.isSuccess && editTrades.length === 0 && (
          <EmptyState title={embedded ? copy.noActiveLinked : mt("intercompany.noActiveLinkedContainers")} />
        )}
        {!embedded && (
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
            {editTrades.map((t) => (
              <Button
                key={t.tradeId}
                type="button"
                variant={selected === t.tradeId ? "default" : "outline"}
                onClick={() => setSelected(t.tradeId)}
              >
                {t.containerNumber} · {viewAmount(t.landedCost || 0)}
              </Button>
            ))}
          </div>
        )}
        {detail.isLoading && <LoadingState title={mt("intercompany.loadingLinkedPurchaseOrder")} />}
        {detail.isError && (
          <ErrorState
            title={mt("intercompany.couldNotLoadThe")}
            description={detail.data ? mt("intercompany.showingTheLastLoaded3") : detail.error?.message}
            actionLabel={mt("intercompany.retry")}
            onAction={() => void detail.refetch()}
            actionPending={detail.isFetching}
          />
        )}
        {validScopedSelection && detail.data && (
          <>
            <div className="rounded-md border p-3 text-sm">
              <strong>{detail.data.containerNumber}</strong>{" "}
              {mtNode("intercompany.revisionConfirmedLandedCost", {
                version: detail.data.version,
                viewAmount: viewAmount(detail.data.landedCost || 0),
                physicalStatus: detail.data.physicalStatus,
              })}
            </div>
            <DataTable
              columns={linkedTradesEditorContentCardSectionColumns({ setRows, viewAmount })}
              rows={detail.data.lines.map((line) => {
                const edited = rows.find((row) => row.lineLinkId === line.lineLinkId);
                return { line, edited };
              })}
              rowKey={({ line }) => line.lineLinkId}
              scrollLabel={mt("intercompany.linkedPurchaseOrderLines")}
            />
            <LinkedPoPostingFields {...{ postingDate, setPostingDate, reason, setReason, editMutation, detail }} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function LinkedPoPostingFields({
  postingDate,
  setPostingDate,
  reason,
  setReason,
  editMutation,
  detail,
}: Pick<
  ReturnType<typeof useLinkedTradesEditorContentState>,
  "postingDate" | "setPostingDate" | "reason" | "setReason" | "editMutation" | "detail"
>) {
  const { t: mt } = useModuleTranslation(intercompanyCatalog);
  if (!detail.data) return null;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="ic-edit-date">{mt("intercompany.adjustmentPostingDate")}</Label>
          <Input id="ic-edit-date" type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ic-edit-reason">{mt("intercompany.reasonSourceEvidence")}</Label>
          <Input id="ic-edit-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>
      <Button
        disabled={editMutation.isPending || detail.isError || detail.data.physicalStatus !== "OTW"}
        onClick={() => editMutation.mutate()}
      >
        {editMutation.isPending
          ? mt("intercompany.validatingBothCompanies")
          : mt("intercompany.synchronizeThisLinkedPurchase")}
      </Button>
    </>
  );
}
