import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { getJson } from "./retailInventoryTypes";

import { RetailSackPayments, type SackSettlement } from "./RetailSackPayments";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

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
        <h4 className="text-sm font-semibold">Factory / Retail receipt reconciliation</h4>
        <Button variant="outline" size="sm" disabled={disabled} onClick={() => setOpen((v) => !v)}>
          {open ? "Hide" : "Review trip"}
        </Button>
      </div>
      {open && (
        <>
          <p className="text-xs text-muted-foreground">
            Compare the original dispatch, booked supplier invoices, physical receipts and paired payments.
          </p>
          <Button variant="outline" size="sm" disabled={disabled || checking} onClick={() => void query.refetch()}>
            Refresh
          </Button>
          {query.isLoading ? (
            <p className="text-sm">Checking original journal vouchers…</p>
          ) : query.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {query.error.message}
            </p>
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
                  onChanged={() => query.refetch()}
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
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          ["Factory receivable", data.expectedFactoryReceivable],
          ["Retail invoices booked", data.bookedRetailPayables],
          ["Awaiting physical receipt", data.prebookedRetailPayables],
          ["Physically received", data.confirmedRetailPayables],
          ["Not received", data.unreceivedValue],
        ].map(([label, value]) => (
          <div key={label} className="rounded border p-2">
            <div className="text-xs text-muted-foreground">{label}</div>
            <strong>USD {value}</strong>
          </div>
        ))}
      </div>
      <p className="text-sm">
        {data.confirmedCount} of {data.totalBales} bales confirmed · {data.reservedCount} reserved ·{" "}
        {data.allReceiptsReconciled ? "Gross receipts match" : "Receipt reconciliation incomplete"}
      </p>
      <ReceiptLines data={data} />

      <div className="rounded border p-2 text-xs text-muted-foreground">
        Whole supplier ledger (all transactions): opening {data.supplierOpeningBalance}; gross credits{" "}
        {data.supplierGrossCredit}; gross debits {data.supplierGrossDebit}.{" "}
        {data.settlementReconciled ? "Paired payment evidence reconciles." : "Party ledger activity requires review."}
      </div>
    </>
  );
}
function ReceiptLines({ data }: { data: Reconciliation }) {
  return (
    <div className="overflow-x-auto max-h-72">
      <MobileCardsTable className="w-full text-xs text-left">
        <thead className="sticky top-0 bg-background">
          <tr className="border-b">
            {["Bale", "Goods", "Charges", "Discount", "Payable", "Status", "Voucher"].map((h) => (
              <th className="p-2" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.lines.map((l) => (
            <tr key={l.baleId} className="border-b">
              <td className="p-2">{l.baleId}</td>
              <td>{l.goodsCost}</td>
              <td>{l.billableChargeCost}</td>
              <td>{l.discountCost}</td>
              <td>{l.payableCost}</td>
              <td className="capitalize">{l.status}</td>
              <td>{l.voucherId ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
