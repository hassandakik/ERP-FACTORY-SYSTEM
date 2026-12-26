import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequestPrivileged } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import type { StaffOrder } from "@shared/retailOnlineOrderStaffContract";
import type { RetailCartPreview } from "../pos/retailTypes";
import {
  buildRetailCheckoutPayment,
  RetailPaymentAccountPicker,
  type RetailPaymentAccounts,
} from "../pos/RetailPaymentAccountSelect";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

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
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { selectedCompany } = useCompany();
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const allocations = order.allocations.filter((a) => a.location_id === locationId);
  const items = allocations.map((a) => ({ variantId: a.variant_id, quantity: a.quantity }));
  const pricing = useQuery({
    queryKey: ["retail-online-fulfillment-price", selectedCompany?.id, order.id, locationId],
    queryFn: async () =>
      (await (
        await apiRequestPrivileged("POST", API.posRetail.cartPreview.path, { locationId, items })
      ).json()) as RetailCartPreview,
    gcTime: 0,
    retry: false,
    staleTime: 0,
  });
  const accounts = useQuery({
    queryKey: ["retail-payment-accounts", selectedCompany?.id],
    queryFn: async () =>
      (await (await apiRequestPrivileged("GET", API.posRetail.paymentAccounts.path)).json()) as RetailPaymentAccounts,
  });
  const total = pricing.data?.pricing.totalAmount ?? 0;
  const payment = buildRetailCheckoutPayment(account, total, accounts.data, null);
  async function submit() {
    if (busy || !payment || pricing.isFetching || pricing.isError || pricing.data?.policy.requiresApproval) return;
    setBusy(true);
    setError("");
    try {
      await apiRequestPrivileged("POST", API.posRetail.sales.path, {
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
        {tNode("retail.fulfill.fulfill", { location: allocations[0]?.location })}{" "}
        {items.reduce((sum, i) => sum + i.quantity, 0)} {t("retail.fulfill.pieces")}
      </p>
      <p className="text-sm">{t("retail.fulfill.confirmPayment")}</p>
      {pricing.isFetching ? (
        <p>{t("retail.fulfill.calculatingTotal")}</p>
      ) : pricing.isError ? (
        <p role="alert">{t("retail.fulfill.priceFailed")}</p>
      ) : (
        <p className="font-semibold">{tNode("retail.fulfill.saleTotal", { total: total.toFixed(2) })}</p>
      )}
      {pricing.data?.policy.requiresApproval && <p role="alert">{t("retail.fulfill.needsApproval")}</p>}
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
          {t("retail.fulfill.back")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
    </section>
  );
}
