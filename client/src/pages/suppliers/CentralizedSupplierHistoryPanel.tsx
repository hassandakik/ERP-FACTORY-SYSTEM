import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { getAppDate } from "@/lib/queryClient";

type History = {
  historyDigest: string;
  history: {
    sourceSupplierId: number;
    sourceCompanyId: number;
    targetSupplierId: number;
    cutoverDate: string;
    opening: string;
    originalClosing: string;
    originalSupplier: { name: string; code: string };
    rows: Array<{
      entryId: number;
      companyName: string | null;
      companyId: number;
      voucherNumber: string;
      voucherType: string;
      bookedDate: string;
      narration: string | null;
      description: string | null;
      debit: string | null;
      credit: string | null;
      transactionCurrency: string;
      transactionDebit: string | null;
      transactionCredit: string | null;
      countsInHistoricalBalance: boolean;
      deleted: boolean;
      optional: boolean;
    }>;
    purchaseOrders: Array<{
      poId: number;
      poNumber: string;
      companyId: number;
      containerNumber: string | null;
      containerStatus: string | null;
    }>;
  };
};
type Response = {
  propertiesCompanyId: number;
  targetSupplierId: number;
  displayOnly: true;
  countsInCurrentLedger: false;
  histories: History[];
  continuityHold?: string | null;
  continuity?: {
    asOf: string;
    opening: string;
    combinedClosing: string;
    liveTargetClosing: string;
    difference: string;
    bridgeRows: Array<{ sourceSupplierId: number; voucherId: number; signedAmount: string }>;
    rows: Array<{
      entryId: number;
      origin: string;
      companyId: number;
      bookedDate: string;
      voucherNumber: string;
      description: string | null;
      narration: string | null;
      debitUsd: string;
      creditUsd: string;
      runningBalance: string;
    }>;
  } | null;
};

export function CentralizedSupplierHistoryPanel({
  supplierId,
  hideBalances = false,
}: {
  supplierId: number;
  hideBalances?: boolean;
}) {
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const asOf = getAppDate();
  const companyId = selectedCompany?.id ?? 0;
  const enabled =
    selectedCompany?.role === "Developer" && selectedCompany?.companyType === "properties" && supplierId > 0;
  const history = useQuery<Response>({
    queryKey: ["/api/intercompany-container-trading/supplier-history", companyId, supplierId, asOf],
    enabled: enabled && open && !hideBalances,
    queryFn: async () => {
      const response = await fetch(
        "/api/intercompany-container-trading/supplier-history?targetSupplierId=" +
          supplierId +
          "&asOf=" +
          encodeURIComponent(asOf),
        { credentials: "include", cache: "no-store" }
      );
      if (!response.ok) throw new Error("Historical supplier archive is unavailable");
      const result = (await response.json()) as Response;
      if (
        result.targetSupplierId !== supplierId ||
        result.propertiesCompanyId !== companyId ||
        !result.displayOnly ||
        result.countsInCurrentLedger !== false
      )
        throw new Error("Archive scope mismatch");
      return result;
    },
    retry: false,
  });
  if (!enabled || hideBalances) return null;
  return (
    <section className="space-y-2 rounded-md border p-3 print:hidden" data-testid="centralized-supplier-history">
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen((current) => !current)}>
        {open ? "Hide original supplier history" : "Original supplier history"}
      </Button>
      {open && (
        <>
          <p className="text-xs text-muted-foreground">
            Historical evidence only. These archived transactions are not added again to the current Properties ledger.
          </p>
          {history.isLoading && <p className="text-sm">Loading archive…</p>}
          {history.isError && (
            <p role="alert" className="text-sm text-destructive">
              {history.error.message}
            </p>
          )}
          {history.data?.histories.length === 0 && (
            <p className="text-sm">No committed supplier centralization history.</p>
          )}
          {history.data?.continuityHold && (
            <p className="text-sm text-destructive">
              Combined statement held: {history.data.continuityHold}. The original archive and ordinary ledger remain
              available.
            </p>
          )}
          {history.data?.continuity && (
            <div className="space-y-2 rounded border p-2">
              <h4 className="text-sm font-semibold">Combined supplier statement (historical USD)</h4>
              <p className="text-xs">
                Opening {history.data.continuity.opening} · Closing {history.data.continuity.combinedClosing} · Ledger
                difference {history.data.continuity.difference}. {history.data.continuity.bridgeRows.length} migration
                entries replaced by the corresponding original history, for display only.
              </p>
              <div className="max-h-80 overflow-auto">
                <Table mobileLayout="cards">
                  <TableHeader>
                    <TableRow>
                      {["Date", "Origin / company", "Voucher", "Narration", "Debit", "Credit", "Running balance"].map(
                        (x) => (
                          <TableHead key={x}>{x}</TableHead>
                        )
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.data.continuity.rows.slice(page * 100, (page + 1) * 100).map((r) => (
                      <TableRow key={r.entryId}>
                        <TableCell>{r.bookedDate}</TableCell>
                        <TableCell>
                          {r.origin === "original-history" ? "Original" : "Properties"} #{r.companyId}
                        </TableCell>
                        <TableCell>{r.voucherNumber}</TableCell>
                        <TableCell>{r.narration ?? r.description}</TableCell>
                        <TableCell>{r.debitUsd}</TableCell>
                        <TableCell>{r.creditUsd}</TableCell>
                        <TableCell>{r.runningBalance}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={(page + 1) * 100 >= history.data.continuity.rows.length}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const url = URL.createObjectURL(
                      new Blob([JSON.stringify(history.data?.continuity, null, 2)], { type: "application/json" })
                    );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `supplier-continuity-${supplierId}-${asOf}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Download reconciled statement
                </Button>
              </div>
            </div>
          )}
          {history.data?.histories.map(({ historyDigest, history: h }) => (
            <details key={h.sourceSupplierId} className="rounded border p-2">
              <summary className="cursor-pointer text-sm font-medium">
                {h.originalSupplier.code} — {h.originalSupplier.name} · Original company #{h.sourceCompanyId} ·{" "}
                {h.cutoverDate}
              </summary>
              <p className="text-xs">
                Original opening: {h.opening} · Original closing: {h.originalClosing} (debit positive) ·{" "}
                {h.purchaseOrders.length} original POs
              </p>
              <p className="break-all text-xs text-muted-foreground">Evidence SHA-256: {historyDigest}</p>
              <div className="max-h-72 overflow-auto">
                <Table mobileLayout="cards">
                  <TableHeader>
                    <TableRow>
                      {[
                        "Date",
                        "Company",
                        "Reference",
                        "Type",
                        "Description",
                        "Dr (USD)",
                        "Cr (USD)",
                        "Native amount",
                        "Status",
                      ].map((x) => (
                        <TableHead key={x}>{x}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {h.rows.map((row) => (
                      <TableRow key={row.entryId}>
                        <TableCell>{row.bookedDate}</TableCell>
                        <TableCell>{row.companyName ?? row.companyId}</TableCell>
                        <TableCell>{row.voucherNumber}</TableCell>
                        <TableCell>{row.voucherType}</TableCell>
                        <TableCell>{row.narration ?? row.description}</TableCell>
                        <TableCell>{row.debit}</TableCell>
                        <TableCell>{row.credit}</TableCell>
                        <TableCell>
                          {row.transactionCurrency} {row.transactionDebit ?? "—"} / {row.transactionCredit ?? "—"}
                        </TableCell>
                        <TableCell>
                          {row.deleted
                            ? "Deleted"
                            : row.optional
                              ? "Optional"
                              : row.countsInHistoricalBalance
                                ? "Original posted line"
                                : "Reference only"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <details className="mt-2">
                <summary className="text-sm cursor-pointer">Original purchase orders</summary>
                <div className="max-h-60 overflow-auto">
                  <Table mobileLayout="cards">
                    <TableHeader>
                      <TableRow>
                        <TableHead>PO</TableHead>
                        <TableHead>Original company</TableHead>
                        <TableHead>Container</TableHead>
                        <TableHead>Original status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {h.purchaseOrders.map((po) => (
                        <TableRow key={po.poId}>
                          <TableCell>{po.poNumber}</TableCell>
                          <TableCell>{po.companyId}</TableCell>
                          <TableCell>{po.containerNumber ?? "—"}</TableCell>
                          <TableCell>{po.containerStatus ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </details>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
