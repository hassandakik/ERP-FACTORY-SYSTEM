import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { DataTable } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
export interface InventoryReconciliation {
  applicable: boolean;
  opening: { openingDate: string; voucherId: number | null } | null;
  ledger: string;
  subLedger: string;
  difference: string;
  sackValuation?: {
    trackedExactValue: string;
    trackedBookedValue: string;
    projectionResidual: string;
    submittedSacks: number;
  };
  locationControl?: {
    locations: { locationId: number; name: string; ordinary: string; tracked: string; value: string }[];
    accounts: {
      accountId: number;
      name: string;
      locations: number[];
      expected: string;
      ledger: string;
      difference: string;
    }[];
    unmapped: string;
    reconciled: boolean;
  };
  pendingSackControl?: {
    pendingSacks: number;
    invalidReceipts: number;
    expected: string;
    ledger: string;
    difference: string;
    reconciled: boolean;
  };
}

export function InventoryBalanceSummary({ reconciliation }: { reconciliation: InventoryReconciliation | undefined }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter(false);
  const { t } = useModuleTranslation(retailCatalog);

  return reconciliation ? (
    <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2">
      <div className="rounded-md border p-2">
        <div className="text-xs text-muted-foreground">{t("retail.retailLedgerPanel.ledger")}</div>
        <strong>{formatDisplayUsd(reconciliation.ledger, 2)}</strong>
      </div>
      <div className="rounded-md border p-2">
        <div className="text-xs text-muted-foreground">{t("retail.retailLedgerPanel.stockSubLedger")}</div>
        <strong>{formatDisplayUsd(reconciliation.subLedger, 2)}</strong>
      </div>
      <div className="rounded-md border p-2">
        <div className="text-xs text-muted-foreground">{t("retail.retailLedgerPanel.difference")}</div>
        <strong className={reconciliation.difference !== "0.00" ? "text-destructive" : ""}>
          {formatDisplayUsd(reconciliation.difference, 2)}
        </strong>
      </div>
    </div>
  ) : null;
}

export function TrackedSackValuation({ control }: { control: InventoryReconciliation["sackValuation"] }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (!control) return null;
  return (
    <div className="rounded-md border p-3 space-y-1">
      <strong>{t("retail.retailLedgerPanel.trackedSackInventory")}</strong>
      <div>
        {tNode("retail.retailLedgerPanel.originalExactRemainingCostUsd", {
          Number: Number(control.trackedExactValue).toFixed(6),
        })}
      </div>
      <div>
        {tNode("retail.retailLedgerPanel.bookedRemainingCostUsedInNet", {
          trackedBookedValue: control.trackedBookedValue,
        })}
      </div>
      <div className="text-xs text-muted-foreground">
        {tNode("retail.retailLedgerPanel.submittedSacksOrdinaryInventoryRemainsSeparately", {
          submittedSacks: control.submittedSacks,
        })}
      </div>
    </div>
  );
}

export function PendingSackLedger({ control }: { control: InventoryReconciliation["pendingSackControl"] }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (!control) return null;
  return (
    <div className="rounded-md border p-3 space-y-1">
      <strong>{t("retail.retailLedgerPanel.pendingSackReconciliation")}</strong>
      <div>
        {tNode("retail.retailLedgerPanel.openPendingReceiptsExpectedUsd", {
          pendingSacks: control.pendingSacks,
          expected: control.expected,
        })}
      </div>
      <div>
        {tNode("retail.retailLedgerPanel.ledgerUsdDifference", { ledger: control.ledger })}{" "}
        <span className={control.reconciled ? "" : "text-destructive"}>{control.difference}</span>
      </div>
      {!control.reconciled && (
        <div className="text-destructive">
          {tNode("retail.retailLedgerPanel.reviewRequiredReceiptsWithMissingOr", {
            invalidReceipts: control.invalidReceipts,
          })}
        </div>
      )}
    </div>
  );
}

export function LocationLedger({ control }: { control: InventoryReconciliation["locationControl"] }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter(false);
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (!control) return null;
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer font-medium">
        {t("retail.retailLedgerPanel.inventoryByLocationAndLedgerAccount")}
      </summary>
      <div className="mt-2">
        <DataTable
          className="text-xs"
          columns={[
            { id: "name", header: t("retail.location"), value: (l) => l.name },
            {
              id: "ordinary",
              header: t("retail.ordinaryStock"),
              value: (l) => l.ordinary,
              format: (value) => formatDisplayUsd(value as string, 2),
            },
            {
              id: "tracked",
              header: t("retail.sackStock"),
              value: (l) => l.tracked,
              format: (value) => formatDisplayUsd(value as string, 2),
            },
            {
              id: "value",
              header: t("retail.totalValue"),
              value: (l) => l.value,
              format: (value) => formatDisplayUsd(value as string, 2),
            },
          ]}
          rows={control.locations}
          rowKey={(l) => l.locationId}
        />
      </div>
      <p className="my-2 text-xs">{t("retail.retailLedgerPanel.forALedgerAccountSharedBy")}</p>
      {control.accounts.map((a) => (
        <p key={a.accountId} className="text-xs">
          {tNode("retail.retailLedgerPanel.stockLedgerDifference", {
            name: a.name,
            expected: a.expected,
            ledger: a.ledger,
          })}{" "}
          <strong>{a.difference}</strong>
        </p>
      ))}
      {control.unmapped !== "0.00" && (
        <p role="alert">
          {tNode("retail.retailLedgerPanel.stockWithoutAMappedAccountUsd", { unmapped: control.unmapped })}
        </p>
      )}
    </details>
  );
}
