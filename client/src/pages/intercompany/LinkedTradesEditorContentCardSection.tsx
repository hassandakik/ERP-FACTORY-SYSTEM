// Extracted from ./LinkedTradesEditor.tsx to keep that module under the source-size cap.
import { formatUsd } from "@/lib/moneyDisplay";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLinkedTradesEditorContentState } from "./useLinkedTradesEditorContentState";
export { RedistributeInvoiceCard } from "./RedistributeInvoiceCard";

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
  const projection = useUsdReportProjection();
  const viewAmount = (amount: string | number) => formatProjectedUsd(projection, amount);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Linked purchase orders</CardTitle>
        <CardDescription>
          Choose a container in this company, then edit quantities, rates or item descriptions.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {list.isLoading && <LoadingState title="Loading linked containers…" />}
        {list.isError && (
          <ErrorState
            title="Could not load linked containers"
            description={list.data ? "Showing the last loaded linked containers." : list.error?.message}
            actionLabel="Retry"
            onAction={() => void list.refetch()}
            actionPending={list.isFetching}
          />
        )}
        {list.isSuccess && editTrades.length === 0 && (
          <EmptyState title={embedded ? copy.noActiveLinked : "No active linked containers"} />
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
        {detail.isLoading && <LoadingState title="Loading linked purchase order…" />}
        {detail.isError && (
          <ErrorState
            title="Could not load the linked purchase order"
            description={detail.data ? "Showing the last loaded purchase order." : detail.error?.message}
            actionLabel="Retry"
            onAction={() => void detail.refetch()}
            actionPending={detail.isFetching}
          />
        )}
        {validScopedSelection && detail.data && (
          <>
            <div className="rounded-md border p-3 text-sm">
              <strong>{detail.data.containerNumber}</strong> · Revision {detail.data.version} · Confirmed landed cost{" "}
              {viewAmount(detail.data.landedCost || 0)} · Status {detail.data.physicalStatus}
            </div>
            <Table mobileLayout="cards" scrollLabel="Linked purchase-order lines">
              <TableHeader>
                <TableRow>
                  <TableHead>Original PO</TableHead>
                  <TableHead>Item description</TableHead>
                  <TableHead className="text-end">Quantity</TableHead>
                  <TableHead className="text-end">Rate (USD)</TableHead>
                  <TableHead className="text-end">Line total (view)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.data.lines.map((line) => {
                  const edited = rows.find((row) => row.lineLinkId === line.lineLinkId);
                  return (
                    <TableRow key={line.lineLinkId}>
                      <TableCell>{line.sourcePoNumber}</TableCell>
                      <TableCell>
                        <Input
                          aria-label={"Description for " + line.sourcePoNumber + " line " + line.lineLinkId}
                          value={edited?.itemName ?? line.itemName}
                          onChange={(e) =>
                            setRows((old) =>
                              old.map((row) =>
                                row.lineLinkId === line.lineLinkId ? { ...row, itemName: e.target.value } : row
                              )
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          aria-label={"Quantity for line " + line.lineLinkId}
                          value={edited?.quantity ?? line.quantity}
                          inputMode="decimal"
                          className="text-end tabular-nums"
                          onChange={(e) =>
                            setRows((old) =>
                              old.map((row) =>
                                row.lineLinkId === line.lineLinkId ? { ...row, quantity: e.target.value } : row
                              )
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          aria-label={"Rate for line " + line.lineLinkId}
                          value={edited?.rate ?? line.rate}
                          inputMode="decimal"
                          className="text-end tabular-nums"
                          onChange={(e) =>
                            setRows((old) =>
                              old.map((row) =>
                                row.lineLinkId === line.lineLinkId ? { ...row, rate: e.target.value } : row
                              )
                            )
                          }
                        />
                      </TableCell>
                      <TableCell className="text-end tabular-nums" title={formatUsd(line.lineTotal || 0)}>
                        {viewAmount(line.lineTotal || 0)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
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
  if (!detail.data) return null;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="ic-edit-date">Adjustment posting date</Label>
          <Input id="ic-edit-date" type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ic-edit-reason">Reason / source evidence</Label>
          <Input id="ic-edit-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>
      <Button
        disabled={editMutation.isPending || detail.isError || detail.data.physicalStatus !== "OTW"}
        onClick={() => editMutation.mutate()}
      >
        {editMutation.isPending ? "Validating both companies…" : "Synchronize this linked purchase order"}
      </Button>
    </>
  );
}
