import { partiesReady, paymentSide, samePaymentAccount, entryAmount } from "./voucherEntryHydration";
import { savedLineAccount, savedLinesAreNamed } from "./savedLineAccounts";
import { typedEntries } from "./voucherMoney";
import { useEffect, useRef } from "react";
import { parseDateLocal } from "@/components/vouchers/PrintTemplate";
import type { UseVoucherHydrationProps } from "./useVoucherHydrationTypes";
import { rememberHydratedVoucherVersion } from "@/lib/voucherEditVersion";

export function useVoucherHydration({
  voucherToEdit,
  allAccounts,
  bankAccounts,
  bankAccountsFetched,
  ledgerAccounts,
  ledgerAccountsFetched,
  suppliers,
  suppliersFetched,
  employees,
  fixedAssets,
  customers,
  customersFetched,
  factorySuppliersList,
  form,
  setTransactionRate,
  setVoucherEffectiveDate,
}: UseVoucherHydrationProps) {
  const hydratedVoucherIdRef = useRef<number | null>(null);

  useEffect(() => {
    // This hydration hook is only for Payment/Receipt vouchers. Stock-transfer
    // voucher detail payloads can expose `entries` in a non-array shape, and the
    // transfer editor owns its own hydration path. Never run payment hydration
    // against those payloads.
    if (
      !voucherToEdit ||
      (voucherToEdit.voucherType !== "Payment" && voucherToEdit.voucherType !== "Receipt") ||
      !Array.isArray(voucherToEdit.entries)
    ) {
      return;
    }

    if (hydratedVoucherIdRef.current === voucherToEdit.id) return;
    // The form fills once, so every account must have its name by then. Lines the server
    // named need no list; only an unnamed line waits for the lists to settle.
    if (!savedLinesAreNamed(voucherToEdit.entries, bankAccountsFetched)) {
      if (!ledgerAccountsFetched || !bankAccountsFetched) return;
      if (!partiesReady(voucherToEdit.entries, factorySuppliersList.length, suppliersFetched, customersFetched)) return;
    }
    const paymentEntry = paymentSide(voucherToEdit, voucherToEdit.entries);
    if (!paymentEntry) return;

    const lookups = {
      ledgerAccounts,
      bankAccounts,
      customers,
      suppliers,
      employees,
      fixedAssets,
      factorySuppliersList,
    };
    const {
      accountType: paymentType,
      accountId: paymentId,
      accountName: paymentName,
    } = savedLineAccount(paymentEntry, lookups, "payment");

    const formEntries = typedEntries(voucherToEdit, voucherToEdit.entries)
      .filter((entry) => !samePaymentAccount(entry, paymentEntry))
      .map((entry) => ({
        ...savedLineAccount(entry, lookups, "line"),
        amount: entryAmount(entry, paymentEntry, voucherToEdit),
        narration: entry.narration || "",
      }))
      .filter((entry) => parseFloat(entry.amount || "0") > 0);

    form.reset({
      paymentAccountType: paymentType,
      paymentAccountId: paymentId,
      paymentAccountName: paymentName,
      paymentAccountNarration: paymentEntry.narration || "",
      voucherDate: parseDateLocal(voucherToEdit.voucherDate),
      entries:
        formEntries.length > 0
          ? formEntries
          : [
              {
                accountType: "ledger",
                accountId: 0,
                accountName: "",
                amount: "",
              },
            ],
      notes: voucherToEdit.description || "",
      optional: voucherToEdit.optional || false,
    });

    hydratedVoucherIdRef.current = voucherToEdit.id;
    rememberHydratedVoucherVersion(voucherToEdit);

    if (voucherToEdit.exchangeRate) {
      setTransactionRate(parseFloat(voucherToEdit.exchangeRate));
    }
    setVoucherEffectiveDate(voucherToEdit.effectiveDate || "");
  }, [
    voucherToEdit,
    allAccounts,
    bankAccounts,
    bankAccountsFetched,
    ledgerAccounts,
    ledgerAccountsFetched,
    suppliers,
    suppliersFetched,
    employees,
    fixedAssets,
    customers,
    customersFetched,
    factorySuppliersList,
    form,
    setVoucherEffectiveDate,
    setTransactionRate,
  ]);

  return { hydratedVoucherIdRef };
}
