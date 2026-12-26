import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import type { RetailPaymentDraft } from "./retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

export interface RetailPaymentAccounts {
  ledgers: Array<{ id: number; code: string; name: string; accountType: string }>;
  banks: Array<{ id: number; code: string; name: string }>;
}

export function paymentAccountValue(payment: RetailPaymentDraft): string {
  if (payment.method === "credit") return "credit";
  if (payment.bankAccountId) return `bank:${payment.bankAccountId}`;
  if (payment.ledgerAccountId) return `ledger:${payment.ledgerAccountId}`;
  return "";
}

export function paymentFromAccount(
  selection: string,
  amount: number,
  accounts: RetailPaymentAccounts
): RetailPaymentDraft {
  if (selection === "credit") return { method: "credit", amount, tenderedAmount: null };
  const [kind, rawId] = selection.split(":");
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(posText("pos.selectAValidPayment"));
  if (kind === "ledger") {
    const account = accounts.ledgers.find((entry) => entry.id === id);
    if (!account) throw new Error(posText("pos.theSelectedLedgerAccount"));
    const method = account.accountType === "Cash" ? "cash" : "bank";
    return { method, amount, tenderedAmount: method === "cash" ? amount : null, ledgerAccountId: id };
  }
  if (kind === "bank" && accounts.banks.some((entry) => entry.id === id)) {
    return { method: "bank", amount, tenderedAmount: null, bankAccountId: id };
  }
  throw new Error(posText("pos.selectAValidPayment"));
}

/** Derive the entire normal sale tender from the header account and priced total.
 * A missing, revoked or invalid destination must never fall back to default cash. */
export function buildRetailCheckoutPayment(
  selection: string,
  total: number,
  accounts: RetailPaymentAccounts | undefined,
  customerId: number | null | undefined
): RetailPaymentDraft | null {
  if (!accounts || !selection || !Number.isFinite(total) || total <= 0) return null;
  if (selection === "credit" && !customerId) return null;
  const amount = Number(total.toFixed(2));
  if (amount <= 0) return null;
  try {
    return paymentFromAccount(selection, amount, accounts);
  } catch {
    return null;
  }
}

/**
 * Retail tender account chooser. Cash/bank ledger and bank account identifiers
 * are namespaced to avoid collisions. Customer credit is an explicit tender
 * method, not a posting account; the caller retains credit eligibility rules.
 */
export function RetailPaymentAccountPicker({
  accounts,
  value,
  onValueChange,
  allowCredit = false,
  customerName,
  id,
  testId,
  className,
  ariaLabel,
}: {
  accounts: RetailPaymentAccounts | undefined;
  value: string;
  onValueChange: (value: string) => void;
  allowCredit?: boolean;
  customerName?: string | null;
  id?: string;
  testId?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const options = [
    ...(accounts?.ledgers ?? []).map((account) => ({
      value: `ledger:${account.id}`,
      name: account.name,
    })),
    ...(accounts?.banks ?? []).map((account) => ({
      value: `bank:${account.id}`,
      name: account.name,
    })),
    ...(allowCredit
      ? [{ value: "credit", name: customerName ? t("pos.customerCredit", { customerName }) : t("pos.customerCredit2") }]
      : []),
  ];
  return (
    <UnifiedAccountPicker
      id={id}
      testId={testId}
      options={options}
      value={value}
      onChange={onValueChange}
      placeholder={t("pos.retailPaymentAccountSelect.selectAccount")}
      ariaLabel={ariaLabel ?? t("pos.paymentAccount")}
      className={className}
      allowClear
    />
  );
}
