import { DataTable } from "@/components/ui/data-table";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./IntercompanyLifecycle.tsx
import { formatUsd } from "@/lib/moneyDisplay";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { newKey, useIntercompanyLifecycleContentState } from "./useIntercompanyLifecycleContentState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyText, intercompanyCatalog } from "@/i18n/catalog/intercompany";

import { type Dispatch, type SetStateAction } from "react";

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
  | "setReceiptKey"
  | "setRedistributed"
  | "setSelectedTradeId"
  | "visibleTrades"
>) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("intercompany.linkedContainerLifecycle")}</CardTitle>
        <CardDescription>{t("intercompany.noActionHereChanges")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.isLoading && <LoadingState title={t("intercompany.loadingLinkedContainerRecords")} />}
        {query.isError && (
          <ErrorState
            title={t("intercompany.cannotAccessTheVerified")}
            description={query.data ? t("intercompany.showingTheLastLoaded") : query.error?.message}
            actionLabel={t("intercompany.retry")}
            onAction={() => void query.refetch()}
            actionPending={query.isFetching}
          />
        )}
        {query.isSuccess && visibleTrades.length === 0 && (
          <EmptyState title={t("intercompany.noLinkedContainerRecords")} />
        )}
        {visibleTrades.length > 0 && (
          <LinkedContainerRecordsTable
            visibleTrades={visibleTrades}
            setSelectedTradeId={setSelectedTradeId}
            setLocationId={setLocationId}
            setEvidence={setEvidence}
            setArrivalVerified={setArrivalVerified}
            setCostVerified={setCostVerified}
            setGoodsNotReceived={setGoodsNotReceived}
            setCashUnchanged={setCashUnchanged}
            setRedistributed={setRedistributed}
            setReceiptKey={setReceiptKey}
            setCancelKey={setCancelKey}
            setDeleteBothConfirmed={setDeleteBothConfirmed}
          />
        )}
      </CardContent>
    </Card>
  );
}

function LinkedContainerRecordsTable({
  visibleTrades,
  setSelectedTradeId,
  setLocationId,
  setEvidence,
  setArrivalVerified,
  setCostVerified,
  setGoodsNotReceived,
  setCashUnchanged,
  setRedistributed,
  setReceiptKey,
  setCancelKey,
  setDeleteBothConfirmed,
}: {
  visibleTrades: ReturnType<typeof useIntercompanyLifecycleContentState>["visibleTrades"];
  setSelectedTradeId: Dispatch<SetStateAction<number | null>>;
  setLocationId: Dispatch<SetStateAction<string>>;
  setEvidence: Dispatch<SetStateAction<string>>;
  setArrivalVerified: Dispatch<SetStateAction<boolean>>;
  setCostVerified: Dispatch<SetStateAction<boolean>>;
  setGoodsNotReceived: Dispatch<SetStateAction<boolean>>;
  setCashUnchanged: Dispatch<SetStateAction<boolean>>;
  setRedistributed: Dispatch<SetStateAction<boolean>>;
  setReceiptKey: Dispatch<SetStateAction<string>>;
  setCancelKey: Dispatch<SetStateAction<string>>;
  setDeleteBothConfirmed: Dispatch<SetStateAction<boolean>>;
}) {
  const { t, tNode } = useModuleTranslation(intercompanyCatalog);
  return (
    <DataTable
      scrollLabel={t("intercompany.linkedContainerRecords")}
      rows={visibleTrades}
      rowKey={(row) => row.tradeId}
      columns={[
        { id: "container", header: uiLabel("container"), cell: (row) => row.containerNumber },
        {
          id: "destination",
          header: uiLabel("erpDestination"),
          cell: (row) => tNode("intercompany.company", { destinationCompanyId: row.destinationCompanyId }),
        },
        {
          id: "cost",
          header: uiLabel("confirmedCost"),
          align: "end",
          className: "tabular-nums",
          cell: (row) => <LifecycleCost cost={row.landedCost} />,
        },
        {
          id: "state",
          header: uiLabel("state"),
          cell: (row) =>
            row.canceled
              ? intercompanyText("intercompany.canceledDate", { date: row.canceled.date })
              : row.received
                ? intercompanyText("intercompany.receivedDate", { date: row.received.date })
                : row.state === "active"
                  ? t("intercompany.inTransit")
                  : row.state,
        },
        {
          id: "action",
          header: uiLabel("action"),
          phone: "actions",
          cell: (row) => (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedTradeId(row.tradeId);
                setLocationId("");
                setEvidence("");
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
          ),
        },
      ]}
    />
  );
}

function LifecycleCost({ cost }: { cost: Parameters<typeof formatUsd>[0] }) {
  const { tNode } = useModuleTranslation(intercompanyCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <>
      {formatDisplayUsd(cost)}
      <div className="text-xs text-muted-foreground">{tNode("intercompany.booked2", { cost: formatUsd(cost) })}</div>
    </>
  );
}
