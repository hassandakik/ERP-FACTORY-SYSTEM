import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { HistoricalOtwPreviewPanel, type HistoricalOtwCandidate } from "./HistoricalOtwPreviewPanel";
import type { TestOtwReview } from "./PropertiesTestCutoverPanel";

type Mapping = {
  sourceSupplierId: number;
  action: "merge" | "create" | "hold";
  targetSupplierId: number | null;
  evidence: string;
};
type Plan = {
  digest: string;
  data: {
    baselineDigest: string;
    propertiesCompanyId: number;
    erpCompanyId: number;
    postingDate: string;
    rows: Array<{
      sourceSupplierId: number;
      sourceName: string;
      targetSupplierId: number | null;
      balance: string;
      targetBefore: string;
      heldReasons: string[];
      legs: {
        source: Array<{ debit: string; credit: string; clearing: boolean }>;
        target: Array<{ debit: string; credit: string; clearing: boolean }>;
      };
    }>;
    readySupplierIds: number[];
    unresolvedSourceSupplierIds: number[];
    signedTransferTotal: string;
    bridgeProjection: {
      grossPayables: string;
      grossAdvances: string;
      zeroCount: number;
      sourceClearingDelta: string;
      propertiesClearingDelta: string;
      groupMatchedClearing: string;
      groupClearingDifference: string;
    };
    postingAuthorized: false;
  };
};

function money(value: string) {
  return value.startsWith("-") ? value.slice(1) + " Cr" : value === "0.00" ? value : value + " Dr";
}

export function SupplierTransferPreviewPanel(props: {
  companyId: number;
  erpCompanyId: number;
  asOf: string;
  baselineDigest: string;
  mappings: Mapping[];
  candidates: HistoricalOtwCandidate[];
  onTestReview?: (value: TestOtwReview | null) => void;
}) {
  const [reason, setReason] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const run = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", API + "/supplier-transfer-preview", {
        erpCompanyId: props.erpCompanyId,
        asOf: props.asOf,
        baselineDigest: props.baselineDigest,
        mappings: props.mappings,
        postingDate: props.asOf,
        reason,
      });
      const result = (await res.json()) as Plan;
      if (
        result.data.baselineDigest !== props.baselineDigest ||
        result.data.propertiesCompanyId !== props.companyId ||
        result.data.erpCompanyId !== props.erpCompanyId ||
        result.data.postingAuthorized !== false
      ) {
        throw new Error("Transfer preview does not match the reviewed company and evidence");
      }
      return result;
    },
    onMutate: () => {
      setPlan(null);
      props.onTestReview?.(null);
      setError("");
    },
    onSuccess: setPlan,
    onError: (err: Error) => setError(err.message),
  });
  const download = () => {
    if (!plan) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "supplier-centralization-preview-" + props.erpCompanyId + "-" + props.asOf + ".json";
    anchor.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="space-y-3 rounded-md border p-4" data-testid="properties-supplier-transfer-preview">
      <h3 className="font-semibold">Phase 3 — supplier history and balance transfer</h3>
      <p className="text-sm text-muted-foreground">
        Preview paired non-cash journals. The original statements remain intact; a separate history archive prevents
        double counting. No live posting, opening-balance edit or source supplier deletion is enabled.
      </p>
      <label className="block text-sm">
        Documented cutover reason
        <input
          className="block w-full rounded-md border border-input bg-background p-2"
          value={reason}
          maxLength={1000}
          disabled={run.isPending}
          onChange={(e) => {
            setReason(e.target.value);
            setPlan(null);
            props.onTestReview?.(null);
          }}
        />
      </label>
      <Button type="button" disabled={run.isPending || reason.trim().length < 10} onClick={() => run.mutate()}>
        {run.isPending ? "Revalidating evidence…" : "Preview supplier transfer journals"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {plan && (
        <>
          <p className="text-sm">
            Eligible for rehearsal: {plan.data.readySupplierIds.length} · Held:{" "}
            {plan.data.rows.filter((r) => r.heldReasons.length).length} · Unreviewed:{" "}
            {plan.data.unresolvedSourceSupplierIds.length}
          </p>
          <p className="text-sm">Signed balance to transfer: {money(plan.data.signedTransferTotal)}</p>
          <div className="grid gap-2 rounded border p-3 text-sm sm:grid-cols-2">
            <p>Payables: {money("-" + plan.data.bridgeProjection.grossPayables)}</p>
            <p>Advances: {money(plan.data.bridgeProjection.grossAdvances)}</p>
            <p>Old-company clearing: {money(plan.data.bridgeProjection.sourceClearingDelta)}</p>
            <p>Properties clearing: {money(plan.data.bridgeProjection.propertiesClearingDelta)}</p>
            <p>Group clearing difference: {plan.data.bridgeProjection.groupClearingDifference}</p>
            <p>Zero-balance history-only: {plan.data.bridgeProjection.zeroCount}</p>
          </div>
          <p className="text-xs text-muted-foreground">
            Matched clearing is not a cash payment. Any subsequent settlement or opening-balance decision is separate.
          </p>
          <p className="break-all text-xs text-muted-foreground">Plan SHA-256: {plan.digest}</p>
          <div className="overflow-x-auto">
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  {[
                    "Original supplier",
                    "Properties target",
                    "Balance",
                    "Original supplier journal",
                    "Properties supplier journal",
                    "Review",
                  ].map((label) => (
                    <TableHead key={label}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {plan.data.rows.map((row) => (
                  <TableRow key={row.sourceSupplierId}>
                    <TableCell>
                      {row.sourceName} #{row.sourceSupplierId}
                    </TableCell>
                    <TableCell>{row.targetSupplierId ?? "New supplier, if approved"}</TableCell>
                    <TableCell>{money(row.balance)}</TableCell>
                    <TableCell>
                      {row.legs.source.length
                        ? row.legs.source
                            .map(
                              (line) =>
                                (line.clearing ? "Clearing" : "Supplier") +
                                ": Dr " +
                                line.debit +
                                " / Cr " +
                                line.credit
                            )
                            .join("; ")
                        : "No journal"}
                    </TableCell>
                    <TableCell>
                      {row.legs.target.length
                        ? row.legs.target
                            .map(
                              (line) =>
                                (line.clearing ? "Clearing" : "Supplier") +
                                ": Dr " +
                                line.debit +
                                " / Cr " +
                                line.credit
                            )
                            .join("; ")
                        : "No journal"}
                    </TableCell>
                    <TableCell>
                      {row.heldReasons.length ? row.heldReasons.join(", ") : "Eligible for isolated rehearsal"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Button variant="outline" type="button" onClick={download}>
            Download transfer plan
          </Button>
        </>
      )}
      <div id="properties-cutover-phase4" className="scroll-mt-24">
        {plan ? (
          <HistoricalOtwPreviewPanel key={plan.digest} {...props} reason={reason} supplierPlanDigest={plan.digest} />
        ) : (
          <section className="space-y-2 rounded-md border p-4">
            <h3 className="font-semibold">Phase 4 — Transfer existing OTW containers at cost</h3>
            <p className="text-sm">
              Enter the documented cutover reason and click Preview supplier transfer journals above to unlock Phase 4.
            </p>
          </section>
        )}
      </div>
    </section>
  );
}
