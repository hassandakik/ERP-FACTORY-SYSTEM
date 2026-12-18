import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./IntercompanyLifecycle.tsx
import { formatUsd } from "@/lib/moneyDisplay";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { newKey, useIntercompanyLifecycleContentState } from "./useIntercompanyLifecycleContentState";

export function IntercompanyLifecycleContentCard({
  query,
  setArrivalVerified,
  setCancelKey,
  setCashUnchanged,
  setCostVerified,
  setDeleteBothConfirmed,
  setEvidence,
  setGoodsNotReceived,
  setLocationId,
  setReason,
  setReceiptKey,
  setRedistributed,
  setSelectedTradeId,
  visibleTrades,
}: Pick<
  ReturnType<typeof useIntercompanyLifecycleContentState>,
  | "query"
  | "setArrivalVerified"
  | "setCancelKey"
  | "setCashUnchanged"
  | "setCostVerified"
  | "setDeleteBothConfirmed"
  | "setEvidence"
  | "setGoodsNotReceived"
  | "setLocationId"
  | "setReason"
  | "setReceiptKey"
  | "setRedistributed"
  | "setSelectedTradeId"
  | "visibleTrades"
>) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Linked container lifecycle</CardTitle>
        <CardDescription>
          No action here changes or removes a physical Properties container. Received stock cannot be canceled without a
          separate audited inventory and COGS correction.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.isLoading && <LoadingState title="Loading linked container records…" />}
        {query.isError && (
          <ErrorState
            title="Cannot access the verified linked trade records."
            description={query.data ? "Showing the last loaded trade records." : query.error?.message}
            actionLabel="Retry"
            onAction={() => void query.refetch()}
            actionPending={query.isFetching}
          />
        )}
        {query.isSuccess && visibleTrades.length === 0 && <EmptyState title="No linked container records" />}
        {visibleTrades.length > 0 && (
          <Table mobileLayout="cards" scrollLabel="Linked container records">
            <TableHeader>
              <TableRow>
                <TableHead>{uiLabel("container")}</TableHead>
                <TableHead>{uiLabel("erpDestination")}</TableHead>
                <TableHead className="text-end">{uiLabel("confirmedCost")}</TableHead>
                <TableHead>{uiLabel("state")}</TableHead>
                <TableHead>{uiLabel("action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleTrades.map((row) => (
                <TableRow key={row.tradeId}>
                  <TableCell>{row.containerNumber}</TableCell>
                  <TableCell>Company #{row.destinationCompanyId}</TableCell>
                  <LifecycleCostCell cost={row.landedCost} />
                  <TableCell>
                    {row.canceled
                      ? "Canceled " + row.canceled.date
                      : row.received
                        ? "Received " + row.received.date
                        : row.state === "active"
                          ? "In transit"
                          : row.state}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedTradeId(row.tradeId);
                        setLocationId("");
                        setEvidence("");
                        setReason("");
                        setArrivalVerified(false);
                        setCostVerified(false);
                        setGoodsNotReceived(false);
                        setCashUnchanged(false);
                        setRedistributed(false);
                        setReceiptKey(newKey());
                        setCancelKey(newKey());
                        setDeleteBothConfirmed(false);
                      }}
                    >
                      {uiLabel("review")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function LifecycleCostCell({ cost }: { cost: Parameters<typeof formatUsd>[0] }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <TableCell className="text-end tabular-nums">
      {formatDisplayUsd(cost)}
      <div className="text-xs text-muted-foreground">Booked: {formatUsd(cost)}</div>
    </TableCell>
  );
}
