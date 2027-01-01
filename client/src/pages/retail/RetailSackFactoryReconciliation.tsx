import { ErrorText } from "@/components/error-help/ErrorText";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { useCompany } from "@/contexts/CompanyContext";
import { getJson } from "./retailInventoryTypes";

import { RetailSackPayments, type SackSettlement } from "./RetailSackPayments";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

type Reconciliation = SackSettlement & {
  financialId: number;
  revision: number;
  sourceFingerprint: string;
  prebookedRetailPayables: string;
  bookedRetailPayables: string;
  expectedFactoryReceivable: string;
  confirmedRetailPayables: string;
  unreceivedValue: string;
  totalBales: number;
  reservedCount: number;
  confirmedCount: number;
  allReceiptsReconciled: boolean;
  supplierOpeningBalance: string;
  supplierGrossCredit: string;
  supplierGrossDebit: string;
  settlementReconciled: boolean;
  lines: {
    baleId: number;
    goodsCost: string;
    billableChargeCost: string;
    discountCost: string;
    payableCost: string;
    status: "unreserved" | "reserved" | "awaiting_receipt" | "confirmed";
    receiptId: number | null;
    voucherId: number | null;
  }[];
};
function useReconciliation(companyId: number, sackId: number, version: number, open: boolean, enabled: boolean) {
  return useQuery<Reconciliation>({
    queryKey: ["retail-sack-factory-reconciliation", companyId, sackId, version],
    queryFn: () => getJson(`/api/retail/sack-intake/${sackId}/factory-reconciliation`),
    enabled: open && enabled,
    staleTime: 0,
    retry: false,
  });
}
export function RetailSackFactoryReconciliation({
  companyId,
  sackId,
  version,
  disabled,
  refreshing = false,
  canApproveInFactory,
}: {
  companyId: number;
  sackId: number;
  version: number;
  disabled: boolean;
  refreshing?: boolean;
  canApproveInFactory: boolean;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  const active = selectedCompany?.id === companyId;
  const query = useReconciliation(companyId, sackId, version, open, active && !disabled);
  if (!active) return null;
  const data = query.data;
  const checking = refreshing || query.isFetching;
  return (
    <section className="rounded-md border p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">
          {t("retail.retailSackFactoryReconciliation.factoryRetailReceiptReconciliation")}
        </h4>
        <Button variant="outline" size="sm" disabled={disabled} onClick={() => setOpen((v) => !v)}>
          {open ? t("retail.hide") : t("retail.reviewTrip")}
        </Button>
      </div>
      {open && (
        <>
          <p className="text-xs text-muted-foreground">
            {t("retail.retailSackFactoryReconciliation.compareTheOriginalDispatchBookedSupplier")}
          </p>
          <Button variant="outline" size="sm" disabled={disabled || checking} onClick={() => void query.refetch()}>
            {t("retail.retailSackFactoryReconciliation.refresh")}
          </Button>
          {query.isLoading ? (
            <p className="text-sm">{t("retail.retailSackFactoryReconciliation.checkingOriginalJournalVouchers")}</p>
          ) : query.isError ? (
            <ErrorText role="alert" className="text-sm text-destructive">
              {query.error.message}
            </ErrorText>
          ) : (
            data && (
              <>
                <ReconciliationDetails data={data} />
                <RetailSackPayments
                  data={data}
                  companyId={companyId}
                  sackId={sackId}
                  disabled={disabled}
                  refreshing={checking}
                  canApproveInFactory={canApproveInFactory}
                  onChanged={() => void query.refetch()}
                />
              </>
            )
          )}
        </>
      )}
    </section>
  );
}

function ReconciliationDetails({ data }: { data: Reconciliation }) {
  const { tNode, t } = useModuleTranslation(retailCatalog);

  return (
    <>
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          [t("retail.factoryReceivable"), data.expectedFactoryReceivable],
          [t("retail.retailInvoicesBooked"), data.bookedRetailPayables],
          [t("retail.awaitingPhysicalReceipt"), data.prebookedRetailPayables],
          [t("retail.physicallyReceived"), data.confirmedRetailPayables],
          [t("retail.notReceived"), data.unreceivedValue],
        ].map(([label, value]) => (
          <div key={label} className="rounded border p-2">
            <div className="text-xs text-muted-foreground">{label}</div>
            <strong>USD {value}</strong>
          </div>
        ))}
      </div>
      <p className="text-sm">
        {tNode("retail.retailSackFactoryReconciliation.ofBalesConfirmedReserved", {
          confirmedCount: data.confirmedCount,
          totalBales: data.totalBales,
          reservedCount: data.reservedCount,
        })}{" "}
        {data.allReceiptsReconciled ? t("retail.grossReceiptsMatch") : t("retail.receiptReconciliationIncomplet")}
      </p>
      <ReceiptLines data={data} />

      <div className="rounded border p-2 text-xs text-muted-foreground">
        {tNode("retail.retailSackFactoryReconciliation.wholeSupplierLedgerAllTransactionsOpening", {
          supplierOpeningBalance: data.supplierOpeningBalance,
          supplierGrossCredit: data.supplierGrossCredit,
          supplierGrossDebit: data.supplierGrossDebit,
        })}{" "}
        {data.settlementReconciled
          ? t("retail.pairedPaymentEvidenceReconcile")
          : t("retail.partyLedgerActivityRequires")}
      </div>
    </>
  );
}
function ReceiptLines({ data }: { data: Reconciliation }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <DataTable
      className="text-xs"
      maxHeight="18rem"
      columns={[
        { id: "bale", header: t("retail.bale"), value: (l) => l.baleId },
        { id: "goods", header: t("retail.goods"), value: (l) => l.goodsCost },
        { id: "charges", header: t("retail.charges"), value: (l) => l.billableChargeCost },
        { id: "discount", header: t("retail.discount"), value: (l) => l.discountCost },
        { id: "payable", header: t("retail.payable"), value: (l) => l.payableCost },
        { id: "status", header: t("retail.status"), className: "capitalize", value: (l) => l.status },
        { id: "voucher", header: t("retail.voucher"), value: (l) => l.voucherId },
      ]}
      rows={data.lines}
      rowKey={(l) => l.baleId}
    />
  );
}
