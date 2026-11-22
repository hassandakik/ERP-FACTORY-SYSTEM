// Extracted from ./ProductionTargetBonusPaymentsPanelView.tsx
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { localDateStr } from "../factoryProductionTargetsModel";
import {
  api,
  type AccountResponse,
  type PaymentRow,
  type PaymentSummary,
} from "./ProductionTargetBonusPaymentsPanelTypes";

export function useProductionTargetBonusPaymentsPanelPart1(initialDate: { initialDate: string }["initialDate"]) {
  const { toast } = useToast();
  const [start, setStart] = useState(initialDate);
  const [end, setEnd] = useState(initialDate);
  const [selected, setSelected] = useState<number[]>([]);
  const [accountId, setAccountId] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => localDateStr(new Date()));
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reverseRow, setReverseRow] = useState<PaymentRow | null>(null);
  const [reversalDate, setReversalDate] = useState(() => localDateStr(new Date()));
  const [reversalReason, setReversalReason] = useState("");

  useEffect(() => {
    setStart(initialDate);
    setEnd(initialDate);
    setSelected([]);
  }, [initialDate]);

  const datesValid = Boolean(start && end && start <= end) && (Date.parse(end) - Date.parse(start)) / 86400000 <= 366;
  // Share the Phase 4 cached authorization response. Non-Admin users never
  // fetch payment accounts/history or see financial payment controls.
  const { data: reviewAccess } = useQuery<{ canDecide: boolean }>({
    // The approval endpoint permits 32 days only. Authorization is invariant
    // by date; use the selected daily date so payment history can cover a year.
    queryKey: ["/api/factory/staff-tracking/production-bonuses", initialDate, initialDate],
    enabled: true,
    queryFn: () =>
      api(
        "GET",
        "/api/factory/staff-tracking/production-bonuses?" +
          new URLSearchParams({ start: initialDate, end: initialDate }).toString()
      ),
  });
  const canViewPayments = reviewAccess?.canDecide === true;
  const key = ["/api/factory/staff-tracking/production-bonuses/payments", start, end];
  const { data, error, isLoading } = useQuery<PaymentSummary>({
    queryKey: key,
    enabled: datesValid && canViewPayments,
    queryFn: () =>
      api(
        "GET",
        `/api/factory/staff-tracking/production-bonuses/payments?` + new URLSearchParams({ start, end }).toString()
      ),
  });
  const { data: accountResponse, error: accountsError } = useQuery<AccountResponse>({
    queryKey: ["/api/factory/staff-tracking/production-bonuses/payment-accounts"],
    enabled: canViewPayments,
    queryFn: () => api("GET", "/api/factory/staff-tracking/production-bonuses/payment-accounts"),
  });
  return {
    toast,
    start,
    setStart,
    end,
    setEnd,
    selected,
    setSelected,
    accountId,
    setAccountId,
    paymentDate,
    setPaymentDate,
    reviewOpen,
    setReviewOpen,
    reverseRow,
    setReverseRow,
    reversalDate,
    setReversalDate,
    reversalReason,
    setReversalReason,
    datesValid,
    canViewPayments,
    data,
    error,
    isLoading,
    accountResponse,
    accountsError,
  };
}
