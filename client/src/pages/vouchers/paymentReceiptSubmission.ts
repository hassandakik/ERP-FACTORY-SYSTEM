// Pre-submit rules for a Payment/Receipt voucher, kept pure so they can be tested apart
// from the form.
import { draftInCurrency } from "./voucherMoney";
import type { toast as showToast } from "@/hooks/use-toast";
import type { VoucherFormData } from "./voucherTypes";
import { vouchersText } from "@/i18n/catalog/vouchers";

export type PaymentReceiptSubmissionCheck =
  { ok: true; validEntries: VoucherFormData["entries"] } | { ok: false; title: string; description: string };

/**
 * A ZMW voucher needs an approved rate (an optional FX-wallet draft does not post, so
 * it is exempt); at least one line needs an account and a positive amount.
 */
export function checkPaymentReceiptSubmission(options: {
  data: VoucherFormData;
  isWalletPayment: boolean;
  postingCurrency: string;
  postingRate: number | null;
}): PaymentReceiptSubmissionCheck {
  const { data } = options;
  if (
    !(options.isWalletPayment && data.optional) &&
    options.postingCurrency === "ZMW" &&
    (!options.postingRate || options.postingRate <= 0)
  ) {
    return {
      ok: false,
      title: vouchersText("vouchers.approvedUsdZmwRate"),
      description: vouchersText("vouchers.enterACompanyExchange"),
    };
  }
  const validEntries = data.entries.filter((entry) => entry.accountId > 0 && parseFloat(entry.amount || "0") > 0);
  if (validEntries.length === 0) {
    return {
      ok: false,
      title: vouchersText("vouchers.validationError"),
      description: vouchersText("vouchers.pleaseAddAtLeast2"),
    };
  }
  const totalDebits = validEntries.reduce((sum, entry) => {
    const amount = parseFloat(entry.amount);
    return sum + (isNaN(amount) ? 0 : amount);
  }, 0);
  if (isNaN(totalDebits) || totalDebits <= 0) {
    return {
      ok: false,
      title: vouchersText("vouchers.validationError"),
      description: vouchersText("vouchers.invalidAmountsDetectedPlease"),
    };
  }
  return { ok: true, validEntries };
}

/** The form values a saved draft restores (its date string becomes a Date again). */
export function restoredDraftValues(data: unknown, currency = "USD"): VoucherFormData | null {
  if (!data) return null;
  const draft = draftInCurrency(data as object & { voucherDate: string | number | Date }, currency);
  return { ...draft, voucherDate: draft.voucherDate ? new Date(draft.voucherDate) : new Date() } as VoucherFormData;
}

export interface PaymentReceiptSubmitDeps<Mirror> {
  isWalletPayment: boolean;
  postingCurrency: string;
  postingRate: number | null;
  /** Throws when the linked company transfer cannot be verified. */
  buildIntercompanyMirror: () => Mirror | null | undefined;
  localSupplierVoucher: boolean;
  confirmWalletPayment: (entries: VoucherFormData["entries"]) => Promise<boolean>;
  toast: typeof showToast;
  save: (payload: VoucherFormData & { intercompanyMirror?: Mirror; localSupplierVoucher?: true }) => void;
}

/** Check, confirm and save a Payment/Receipt voucher; a refusal is shown as a toast. */
export async function submitPaymentReceipt<Mirror>(
  data: VoucherFormData,
  deps: PaymentReceiptSubmitDeps<Mirror>
): Promise<void> {
  const { toast } = deps;
  const check = checkPaymentReceiptSubmission({
    data,
    isWalletPayment: deps.isWalletPayment,
    postingCurrency: deps.postingCurrency,
    postingRate: deps.postingRate,
  });
  if (!check.ok) {
    toast({ title: check.title, description: check.description, variant: "destructive" });
    return;
  }
  const { validEntries } = check;
  let intercompanyMirror;
  try {
    intercompanyMirror = deps.buildIntercompanyMirror();
  } catch (error) {
    toast({
      title: vouchersText("vouchers.verifyLinkedCompanyTransfer"),
      description: error instanceof Error ? error.message : vouchersText("vouchers.verifyTheActualBank"),
      variant: "destructive",
    });
    return;
  }
  if (intercompanyMirror && deps.isWalletPayment) {
    toast({
      title: vouchersText("vouchers.chooseANormalBank"),
      description: vouchersText("vouchers.fxWalletSettlementCannot"),
      variant: "destructive",
    });
    return;
  }
  if (deps.isWalletPayment && !data.optional && !(await deps.confirmWalletPayment(validEntries))) return;
  deps.save({
    ...data,
    entries: validEntries,
    ...(intercompanyMirror ? { intercompanyMirror } : {}),
    ...(deps.localSupplierVoucher && !intercompanyMirror ? { localSupplierVoucher: true as const } : {}),
  });
}
