import { erpEndpoints } from "@/lib/api/erpEndpoints";
// Extracted from ./RetailSackPayments.tsx
import { useSackReviewGuard } from "./useSackReviewGuard";
import { useState, useMemo } from "react";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { apiRequest } from "@/lib/queryClient";
import { localISODate } from "./retailSupplierImportSpreadsheet";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

export type Account = { id: number; name: string; type: "bank" | "cash" };
export type Payment = {
  paymentId: number;
  amount: string;
  paymentDate: string;
  transferReference: string;
  reversed: boolean;
  factoryVoucherId: number;
  retailVoucherId: number;
  factoryReversalVoucherId: number | null;
  retailReversalVoucherId: number | null;
};
export type SackSettlement = {
  paymentAvailable: boolean;
  paymentAccounts: { factory: Account[]; retail: Account[] };
  settlement: {
    paid: string;
    factoryOutstanding: string;
    retailOutstanding: string;
    remainingByReceipt: Record<string, string>;
    unallocatedPartyActivity: boolean;
    payments: Payment[];
  };
};
export const cents = (input: string) => {
  if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
};
const format = (n: bigint) => String(n / 100n) + "." + String(n % 100n).padStart(2, "0");
export type PaymentProps = {
  data: SackSettlement;
  companyId: number;
  sackId: number;
  disabled: boolean;
  refreshing?: boolean;
  canApproveInFactory: boolean;
  onChanged: () => void;
};

function allocatePayment(amounts: Record<string, string>, remaining: Record<string, string>) {
  const allocations = Object.entries(amounts).filter(([, value]) => value.trim() !== "" && cents(value) !== 0n);
  const valid =
    allocations.length > 0 &&
    allocations.every(([id, v]) => {
      const amount = cents(v);
      return amount !== null && amount <= (cents(remaining[id] ?? "0") ?? 0n);
    });
  const total = format(allocations.reduce((n, [, v]) => n + (cents(v) ?? 0n), 0n));
  return { allocations, valid, total };
}

/** The sack's own balances are one of these, so the payment stays busy until they are loaded again. */
const PAYMENT_LISTS = [
  "retail-inventory-reconciliation",
  "retail-sack-factory-reconciliation",
  API.vouchers.root.path,
  API.daybook.root.path,
  API.suppliers.list.path,
  API.customers.list.path,
].map((key) => [key]);

function usePaymentPost(canPay: boolean, sackId: number, onAccepted: () => void) {
  const { t } = useModuleTranslation(retailCatalog);
  return useSaveAction({
    mutationFn: async (action: { path: string; body: Record<string, unknown> }) => {
      if (!canPay) throw Error(t("retail.reopenThisSackIn"));
      return (await apiRequest("POST", erpEndpoints.sackAction(sackId, action.path), action.body)).json();
    },
    onAccepted,
    invalidate: PAYMENT_LISTS,
    waitForRefresh: true,
    errorTitle: shownOnScreen,
  });
}

export function usePayment({
  data,
  companyId,
  sackId,
  disabled,
  refreshing = false,
  canApproveInFactory,
  onChanged,
}: PaymentProps) {
  const access = useSackOperatorAccess(companyId);
  const canPay = access.financialApproval && canApproveInFactory && data.paymentAvailable;
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [retail, setRetail] = useState(""),
    [factory, setFactory] = useState("");
  const [date, setDate] = useState(localISODate),
    [reference, setReference] = useState(""),
    [evidence, setEvidence] = useState("");
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const { allocations, valid, total } = allocatePayment(amounts, data.settlement.remainingByReceipt);
  const changed = () => setAttempt(crypto.randomUUID());
  const identity = useMemo(() => ({ sackId, data, attempt }), [sackId, data, attempt]);
  const reviewIsCurrent = useSackReviewGuard(companyId, canPay && !disabled && !refreshing, identity);
  const post = usePaymentPost(canPay, sackId, () => {
    changed();
    setAmounts({});
    setReference("");
    setEvidence("");
    onChanged();
  });
  const editLocked = disabled || post.isPending || !canPay;
  const locked = editLocked || refreshing;

  return {
    data,
    access,
    canPay,
    post,
    editLocked,
    locked,
    amounts,
    setAmounts,
    retail,
    setRetail,
    setDate,
    setReference,
    setEvidence,
    factory,
    setFactory,
    date,
    reference,
    evidence,
    attempt,
    reviewIsCurrent,
    changed,
    total,
    allocations,
    valid,
  };
}
