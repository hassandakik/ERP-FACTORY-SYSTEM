import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { maliDepotRentText } from "@/i18n/maliDepotRentTranslations";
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

function VoucherReview({
  payment,
  prepaid,
}: {
  payment: Review["payments"][number];
  prepaid: Review["accounts"]["prepaid"];
}) {
  const text = maliDepotRentText(useApplicationLanguageCode());
  const { snapshot, allocations } = payment;
  return (
    <details className="min-w-0 rounded border p-2">
      <summary className="wrap-anywhere">
        {snapshot.voucher.voucherNumber} · {snapshot.voucher.voucherDate} · {text("cashPreserved", snapshot.cash)}
      </summary>
      <DataTable
        aria-label={text("entry")}
        mobileLayout="cards"
        columns={[
          { id: "entry", header: text("entry"), cell: (entry) => entry.id, phone: "title" },
          {
            id: "original",
            header: text("originalAccount"),
            cell: (entry) => entry.ledgerAccountId ?? text("otherSubledger"),
          },
          {
            id: "proposed",
            header: text("proposedAccount"),
            cell: (entry) => (entry.id === snapshot.target.id ? `${prepaid.name} (#${prepaid.id})` : text("unchanged")),
          },
          { id: "debit", header: text("debit"), cell: (entry) => entry.debitAmount, numeric: true },
          { id: "credit", header: text("credit"), cell: (entry) => entry.creditAmount, numeric: true },
          {
            id: "narration",
            header: text("narration"),
            cell: (entry) => entry.narration,
            className: "wrap-anywhere",
            phone: "wide",
          },
        ]}
        rows={snapshot.entries}
        rowKey={(entry) => entry.id}
        rowProps={(entry) => ({ className: entry.id === snapshot.target.id ? "font-semibold" : undefined })}
      />
      <p className="my-2 text-sm">{text("historicalRate", payment.p.historicalCfaPerUsd, payment.p.fxEvidence)}</p>
      {payment.provenance?.type === "LEGACY_VOUCHER_ADOPTION" && (
        <p className="my-2 text-sm">{text("legacyVoucher")}</p>
      )}
      {payment.pricing && (
        <p className="my-2 text-sm">
          {text("roundingEvidence", payment.pricing.settlementCfa, payment.pricing.roundingResidualCfa)}
        </p>
      )}
      {payment.fx?.type === "VOUCHER_NARRATION_AND_SAME_DAY_ERP_RATE" && (
        <p className="my-2 text-sm">{text("sameDayEvidence", payment.fx.narration)}</p>
      )}
      {payment.fx?.type === "OWNER_ATTESTATION" && (
        <p className="my-2 text-sm">
          {text("ownerEvidence", payment.fx.effectiveDate)}
          {payment.fx.corroboration &&
            ` ${text("laterCorroboration", payment.fx.corroboration.effectiveDate, payment.fx.corroboration.recordedRate)}`}
        </p>
      )}
      <ul className="my-2 text-sm">
        {allocations.map((month) => (
          <li key={`${month.year}-${month.month}`}>
            {text("allocation", `${month.year}-${String(month.month).padStart(2, "0")}`, month.cfa, month.bookUsd)}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function DepotHistoricalRentReview() {
  const text = maliDepotRentText(useApplicationLanguageCode());
  const [source, setSource] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const preview = useMutation({
    mutationFn: async (sourceText: string) => {
      const batch: unknown = JSON.parse(sourceText);
      const response = await apiRequest("POST", erpEndpoints.maliDepotRentPreview, batch);
      return { batch, review: (await response.json()) as Review };
    },
  });
  const apply = useMutation({
    mutationFn: async (data: NonNullable<typeof preview.data>) => {
      const response = await apiRequest("POST", erpEndpoints.maliDepotRentApply, {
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
      <summary className="font-medium">{text("reviewTitle")}</summary>
      <div className="mt-3 space-y-3">
        <MaliDepotContractDraft />
        <p className="text-sm">{text("reviewHelp")}</p>
        <label className="block text-sm" htmlFor="depot-source-payment-plan">
          {text("reviewedBatch")}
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
          className="h-auto min-h-9 max-w-full whitespace-normal text-start"
          disabled={busy || !source.trim()}
          onClick={() => {
            setConfirmed(false);
            apply.reset();
            preview.mutate(source);
          }}
        >
          {text("preview")}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error.message}
          </p>
        )}
        {data && !apply.isSuccess && (
          <>
            {!data.review.applyEnabled && <p className="text-sm">{text("disabled")}</p>}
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
              {text("confirm")}
            </label>
            <Button
              type="button"
              disabled={busy || !confirmed || !data.review.applyEnabled}
              onClick={() => apply.mutate(data)}
            >
              {text("convert")}
            </Button>
          </>
        )}
        {apply.data && (
          <p role="status">
            {text("result", apply.data.payments.length, apply.data.cashMovementUsd, apply.data.newVouchers)}
          </p>
        )}
      </div>
    </details>
  );
}
