import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequestPrivileged } from "@/lib/queryClient";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { useCompany } from "@/contexts/CompanyContext";
import type { StaffOrder } from "@shared/retailOnlineOrderStaffContract";
import type { RetailCartPreview } from "../pos/retailTypes";
import {
  buildRetailCheckoutPayment,
  RetailPaymentAccountPicker,
  type RetailPaymentAccounts,
} from "../pos/RetailPaymentAccountSelect";

async function priceSale(locationId: number, items: { variantId: number; quantity: number }[]) {
  const response = await apiRequestPrivileged("POST", erpEndpoints.posRetailCartPreview, { locationId, items });
  return (await response.json()) as RetailCartPreview;
}

async function readPaymentAccounts() {
  const response = await apiRequestPrivileged("GET", erpEndpoints.posRetailPaymentAccounts);
  return (await response.json()) as RetailPaymentAccounts;
}

export function RetailOnlineOrderFulfillment({
  order,
  locationId,
  onFinished,
  onBack,
}: {
  order: StaffOrder;
  locationId: number;
  onFinished: () => Promise<void>;
  onBack: () => void;
}) {
  const { selectedCompany } = useCompany();
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const allocations = order.allocations.filter((a) => a.location_id === locationId);
  const items = allocations.map((a) => ({ variantId: a.variant_id, quantity: a.quantity }));
  const pricing = useQuery({
    queryKey: ["retail-online-fulfillment-price", selectedCompany?.id, order.id, locationId],
    queryFn: () => priceSale(locationId, items),
    gcTime: 0,
    retry: false,
    staleTime: 0,
  });
  const accounts = useQuery({
    queryKey: ["retail-payment-accounts", selectedCompany?.id],
    queryFn: readPaymentAccounts,
  });
  const total = pricing.data?.pricing.totalAmount ?? 0;
  const payment = buildRetailCheckoutPayment(account, total, accounts.data, null);
  async function submit() {
    if (busy || !payment || pricing.isFetching || pricing.isError || pricing.data?.policy.requiresApproval) return;
    setBusy(true);
    setError("");
    try {
      await apiRequestPrivileged("POST", erpEndpoints.posRetailSales, {
        onlineOrderId: order.id,
        locationId,
        idempotencyKey: key,
        items,
        payments: [payment],
        notes: "Online order " + order.id,
      });
      await onFinished();
      onBack();
    } catch {
      setError("Sale could not be confirmed. Refresh the inbox before changing payment or retrying.");
      await onFinished();
      await pricing.refetch();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-2 rounded-md border p-3">
      <p className="font-medium">
        Fulfill {allocations[0]?.location} · {items.reduce((sum, i) => sum + i.quantity, 0)} pieces
      </p>
      <p className="text-sm">
        Confirm payment received before posting. Current POS prices, promotions and taxes apply.
      </p>
      {pricing.isFetching ? (
        <p>Calculating total…</p>
      ) : pricing.isError ? (
        <p role="alert">Unable to price this sale.</p>
      ) : (
        <p className="font-semibold">Sale total: {total.toFixed(2)}</p>
      )}
      {pricing.data?.policy.requiresApproval && (
        <p role="alert">This sale requires pricing approval and cannot be completed here.</p>
      )}
      <RetailPaymentAccountPicker
        accounts={accounts.data}
        value={account}
        onValueChange={setAccount}
        ariaLabel="Received payment account"
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy || !payment || pricing.isFetching || pricing.isError || pricing.data?.policy.requiresApproval}
          onClick={() => void submit()}
        >
          {busy ? "Posting…" : "Confirm paid sale"}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={onBack}>
          Back
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
