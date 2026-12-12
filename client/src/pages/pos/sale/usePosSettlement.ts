// How the sale is settled: date, cash/bank account or credit customer.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAppDate } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import type { BankAccountRow, LedgerPickerAccount } from "../pos-components/posTypes";
import type { PosPaymentAccountType, PosSettlementController } from "./posSaleContracts";
import type { PosSaleSession } from "./usePosSaleSession";

export interface PosSettlement extends PosSettlementController {
  /** Every ledger account, for reading an edited receipt's payment line. */
  allLedgerAccounts: LedgerPickerAccount[];
}

export function usePosSettlement(session: PosSaleSession): PosSettlement {
  const { posUser, editVoucherId, isSpCompany, authUser } = session;
  const { active: activeLocation, posSelected } = session.locations;
  const [saleDate, setSaleDate] = useState(getAppDate());
  const [paymentAccountType, setPaymentAccountType] = useState<PosPaymentAccountType>("cash");
  const [paymentAccountId, setPaymentAccountId] = useState<string | null>(null);
  const [isCreditSale, setIsCreditSale] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");

  const { data: bankAccounts = [] } = useQuery<BankAccountRow[]>({
    queryKey: [API.bankAccounts.list.path],
    enabled: !!activeLocation,
  });
  const { data: allLedgerAccounts = [] } = useQuery<LedgerPickerAccount[]>({
    queryKey: [API.ledgerAccounts.picker.path],
    enabled: !!activeLocation,
  });
  // Warms the POS customer list for credit sales by users who may see customers.
  useQuery<LedgerPickerAccount[]>({
    queryKey: [API.pos.customers.path],
    enabled: isCreditSale && authUser?.canAccessCustomers === true,
  });
  const cashLedgerAccounts = useMemo(
    () => (Array.isArray(allLedgerAccounts) ? allLedgerAccounts : []).filter((acc) => acc.accountType === "Cash"),
    [allLedgerAccounts]
  );
  const customerAccounts = useMemo(
    () => (Array.isArray(allLedgerAccounts) ? allLedgerAccounts : []).filter((acc) => acc.accountType === "Asset"),
    [allLedgerAccounts]
  );

  // Supplier Partner sales support cash or bank settlement, same as normal
  // ERP POS — but never credit: /api/sp/sales has no credit-sale support.
  // Enforce only the credit restriction in state (not just hidden UI) so a
  // lingering credit toggle from a prior company can never leak through.
  useEffect(() => {
    if (!isSpCompany) return;
    setIsCreditSale(false);
  }, [isSpCompany, setIsCreditSale]);

  // Set default cash account for POS users from location mapping — applies to
  // Supplier Partner companies too, same as normal ERP POS.
  useEffect(() => {
    if (editVoucherId) return;
    const locCashId = posSelected?.cashAccountId;
    if (posUser && locCashId) {
      setPaymentAccountType("cash");
      setPaymentAccountId(String(locCashId));
    }
  }, [posUser, posSelected, editVoucherId, setPaymentAccountType, setPaymentAccountId]);

  return {
    saleDate,
    setSaleDate,
    paymentAccountType,
    setPaymentAccountType,
    paymentAccountId,
    setPaymentAccountId,
    isCreditSale,
    setIsCreditSale,
    selectedCustomerId,
    setSelectedCustomerId,
    bankAccounts,
    cashLedgerAccounts,
    customerAccounts,
    allLedgerAccounts,
  };
}
