import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { MaliDepotContractDraft } from "./MaliDepotContractDraft";

type Entry = {
  id: number;
  ledgerAccountId: number | null;
  debitAmount: string;
  creditAmount: string;
  narration: string | null;
};
type Allocation = { year: number; month: number; cfa: string; bookUsd: string };
type Review = {
  planHash: string;
  accounts: { prepaid: { id: number; name: string }; rent: { id: number; name: string } };
  applyEnabled: boolean;
  payments: Array<{
    p: { historicalCfaPerUsd: string; fxEvidence: string };
    provenance?: { type: "CANONICAL_MANUAL_POSTING" | "LEGACY_VOUCHER_ADOPTION" };
    pricing?: { settlementCfa: string; roundingResidualCfa: string };
    fx?:
      | { type: "VOUCHER_NARRATION_AND_SAME_DAY_ERP_RATE"; narration: string; effectiveDate: string }
      | {
          type: "OWNER_ATTESTATION";
          effectiveDate: string;
          corroboration: { effectiveDate: string; recordedRate: string } | null;
        };
    snapshot: {
      voucher: { voucherNumber: string; voucherDate: string; totalAmount: string };
      target: { id: number };
      cash: string;
      entries: Entry[];
    };
    allocations: Allocation[];
  }>;
};
type Result = { cashMovementUsd: string; newVouchers: number; payments: Array<{ paymentGroupId: string }> };

const endpoint = "/api/erp/rental/admin/mali-depot-1-source-payment";

function VoucherReview({
  payment,
  prepaid,
}: {
  payment: Review["payments"][number];
  prepaid: Review["accounts"]["prepaid"];
}) {
  const { snapshot, allocations } = payment;
  return (
    <details className="rounded border p-2">
      <summary>
        {snapshot.voucher.voucherNumber} · {snapshot.voucher.voucherDate} · Cash credit unchanged: USD {snapshot.cash}
      </summary>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th>Entry</th>
              <th>Original account</th>
              <th>Proposed account</th>
              <th>Debit USD</th>
              <th>Credit USD</th>
              <th>Narration</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.entries.map((entry) => (
              <tr key={entry.id} className={entry.id === snapshot.target.id ? "font-semibold" : undefined}>
                <td>{entry.id}</td>
                <td>{entry.ledgerAccountId ?? "Other subledger"}</td>
                <td>{entry.id === snapshot.target.id ? `${prepaid.name} (#${prepaid.id})` : "Unchanged"}</td>
                <td>{entry.debitAmount}</td>
                <td>{entry.creditAmount}</td>
                <td>{entry.narration}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="my-2 text-sm">
        Historical rate: {payment.p.historicalCfaPerUsd} CFA/USD. Evidence: {payment.p.fxEvidence}
      </p>
      {payment.provenance?.type === "LEGACY_VOUCHER_ADOPTION" && (
        <p className="my-2 text-sm">
          Reviewed legacy voucher adoption. No source tags or posting requests will be added.
        </p>
      )}
      {payment.pricing && (
        <p className="my-2 text-sm">
          Evidenced settlement: CFA {payment.pricing.settlementCfa}; rounding residual: CFA{" "}
          {payment.pricing.roundingResidualCfa}. No rounding entry will be posted.
        </p>
      )}
      {payment.fx?.type === "VOUCHER_NARRATION_AND_SAME_DAY_ERP_RATE" && (
        <p className="my-2 text-sm">Voucher narration and same-day ERP rate: {payment.fx.narration}</p>
      )}
      {payment.fx?.type === "OWNER_ATTESTATION" && (
        <p className="my-2 text-sm">
          Owner-attested rate for {payment.fx.effectiveDate}, not a same-day ERP rate record.
          {payment.fx.corroboration &&
            ` Later corroboration only: ${payment.fx.corroboration.effectiveDate}, ${payment.fx.corroboration.recordedRate} CFA/USD.`}
        </p>
      )}
      <ul className="my-2 text-sm">
        {allocations.map((month) => (
          <li key={`${month.year}-${month.month}`}>
            {month.year}-{String(month.month).padStart(2, "0")}: CFA {month.cfa} · historical book cost USD{" "}
            {month.bookUsd}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function DepotHistoricalRentReview() {
  const [source, setSource] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const preview = useMutation({
    mutationFn: async (sourceText: string) => {
      const batch: unknown = JSON.parse(sourceText);
      const response = await apiRequest("POST", `${endpoint}/preview`, batch);
      return { batch, review: (await response.json()) as Review };
    },
  });
  const apply = useMutation({
    mutationFn: async (data: NonNullable<typeof preview.data>) => {
      const response = await apiRequest("POST", `${endpoint}/apply`, {
        batch: data.batch,
        confirm: true,
        approvedHash: data.review.planHash,
      });
      return (await response.json()) as Result;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
  });
  const busy = preview.isPending || apply.isPending;
  const data = preview.data;
  const error = preview.error ?? apply.error;

  return (
    <details className="rounded border p-3">
      <summary className="font-medium">Depot 1: link original payments</summary>
      <div className="mt-3 space-y-3">
        <MaliDepotContractDraft />
        <p className="text-sm">
          Review the exact voucher entries and historical FX before converting. No cash is reposted.
        </p>
        <label className="block text-sm" htmlFor="depot-source-payment-plan">
          Reviewed batch JSON
        </label>
        <Textarea
          id="depot-source-payment-plan"
          value={source}
          disabled={busy}
          onChange={(event) => {
            setSource(event.target.value);
            setConfirmed(false);
            preview.reset();
            apply.reset();
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy || !source.trim()}
          onClick={() => {
            setConfirmed(false);
            apply.reset();
            preview.mutate(source);
          }}
        >
          Preview original and proposed entries
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error.message}
          </p>
        )}
        {data && !apply.isSuccess && (
          <>
            {!data.review.applyEnabled && (
              <p className="text-sm">
                Live conversion is disabled. You can review the proposed changes without posting.
              </p>
            )}
            {data.review.payments.map((payment) => (
              <VoucherReview
                key={payment.snapshot.target.id}
                payment={payment}
                prepaid={data.review.accounts.prepaid}
              />
            ))}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                disabled={busy}
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              I approve converting these four exact original payment entries.
            </label>
            <Button
              type="button"
              disabled={busy || !confirmed || !data.review.applyEnabled}
              onClick={() => apply.mutate(data)}
            >
              Convert reviewed batch
            </Button>
          </>
        )}
        {apply.data && (
          <p role="status">
            Linked {apply.data.payments.length} original payments. Cash change: USD {apply.data.cashMovementUsd}. New
            vouchers: {apply.data.newVouchers}.
          </p>
        )}
      </div>
    </details>
  );
}
