// The Payment/Receipt voucher form: react-hook-form state, totals, the posting currency
// and rate, and the unsaved-draft autosave.
import { draftWithCurrency } from "./voucherMoney";
import { postedVoucherEffect, type PostedEffect } from "./postedVoucherEffect";
import { useEffect, useMemo } from "react";
import { useForm, useFieldArray, useWatch, type UseFormReturn, type UseFieldArrayReturn } from "react-hook-form";
import { format } from "date-fns";
import { zodResolver } from "@/lib/form-resolver";
import { useZmwVoucherRate } from "@/hooks/useZmwVoucherRate";
import { useFormDraft } from "@/hooks/useFormDraft";
import type { Voucher } from "@shared/schema";
import { voucherFormSchema, type VoucherFormData } from "./voucherTypes";
import type { VoucherTab } from "../vouchersPageSupport";
import type { Currency } from "@/contexts/CurrencyContextValueProvider";

type VoucherEntryRow = VoucherFormData["entries"][number];

export interface PaymentReceiptFormInput {
  activeTab: VoucherTab;
  voucherIdToEdit: number | null;
  isFactoryMode: boolean;
  companyId: number | null;
  /** The voucher being edited, once loaded. */
  voucherToEdit:
    (Pick<Voucher, "currency" | "exchangeRate"> & Parameters<typeof postedVoucherEffect>[0]) | null | undefined;
  /** The user's currency toggle and the rate for it (transaction rate or the daily rate). */
  selectedCurrency: Currency;
  exchangeRate: number | null;
}

export interface PaymentReceiptForm {
  form: UseFormReturn<VoucherFormData>;
  fieldArray: UseFieldArrayReturn<VoucherFormData, "entries", "id">;
  entries: VoucherEntryRow[];
  watchedEntries: VoucherEntryRow[];
  total: number;
  /** What the voucher being edited has already posted to each account. */
  postedEffect: PostedEffect;
  postingCurrency: Currency;
  postingRate: number | null;
  draft: {
    hasDraft: boolean;
    age: string | null;
    data: unknown;
    discard: () => void;
  };
}

/**
 * Editing a historical voucher keeps its native currency and the rate it was saved at,
 * whatever the user's currency toggle says; a new ZMW voucher uses the approved rate for
 * its date.
 */
export function paymentPostingTerms(options: {
  voucherIdToEdit: number | null;
  editedCurrency: string | null | undefined;
  editedRate: unknown;
  selectedCurrency: Currency;
  dateZmwRate: number | null;
  exchangeRate: number | null;
}): { postingCurrency: Currency; postingRate: number | null } {
  const priorRate = Number(options.editedRate);
  const savedRate = Number.isFinite(priorRate) && priorRate > 0 ? priorRate : null;
  const isEditingZmw = !!options.voucherIdToEdit && options.editedCurrency === "ZMW";
  const postingCurrency =
    options.voucherIdToEdit && ["ZMW", "CFA", "USD", "EUR"].includes(options.editedCurrency ?? "")
      ? ((options.editedCurrency as Currency | null | undefined) ?? options.selectedCurrency)
      : options.selectedCurrency;
  if (postingCurrency === "ZMW") {
    return { postingCurrency, postingRate: isEditingZmw ? savedRate : options.dateZmwRate };
  }
  // A EUR voucher (FX agent wallet payment) keeps the rate it was saved at.
  if (options.voucherIdToEdit && postingCurrency === "EUR") return { postingCurrency, postingRate: savedRate };
  return { postingCurrency, postingRate: options.exchangeRate };
}

export function usePaymentReceiptForm(input: PaymentReceiptFormInput): PaymentReceiptForm {
  const { activeTab, voucherIdToEdit, voucherToEdit } = input;
  const form = useForm<VoucherFormData>({
    resolver: zodResolver(voucherFormSchema),
    defaultValues: {
      paymentAccountType: "bank",
      paymentAccountId: 0,
      paymentAccountName: "",
      voucherDate: new Date(),
      entries: [{ accountType: "ledger", accountId: 0, accountName: "", amount: "" }],
      paymentAccountNarration: "",
      notes: "",
      optional: false,
    },
  });

  const fieldArray = useFieldArray({ control: form.control, name: "entries" });
  const entries = form.watch("entries");
  const paymentVoucherDate = format(form.watch("voucherDate") ?? new Date(), "yyyy-MM-dd");
  const { rate: dateSpecificZmwRate } = useZmwVoucherRate(paymentVoucherDate);
  const { postingCurrency, postingRate } = paymentPostingTerms({
    voucherIdToEdit,
    editedCurrency: voucherToEdit?.currency,
    editedRate: voucherToEdit?.exchangeRate,
    selectedCurrency: input.selectedCurrency,
    dateZmwRate: dateSpecificZmwRate,
    exchangeRate: input.exchangeRate,
  });
  const watchedEntries = useWatch({ control: form.control, name: "entries" });
  const total = entries.reduce((sum, entry) => sum + (parseFloat(entry.amount) || 0), 0);

  const postedEffect = useMemo(
    () => postedVoucherEffect(voucherIdToEdit ? voucherToEdit : null),
    [voucherIdToEdit, voucherToEdit]
  );

  const {
    hasDraft,
    draftAge,
    draft,
    scheduleSave: schedulePaymentSave,
    discardDraft,
  } = useFormDraft({
    entityType: activeTab === "receipt" ? "voucher-receipt" : "voucher-payment",
    mode: input.isFactoryMode ? "factory" : "erp",
    companyId: input.companyId,
    enabled: !voucherIdToEdit && (activeTab === "payment" || activeTab === "receipt"),
  });

  // Subscribe to changes instead of calling watch() during render: a whole-form
  // watch() re-rendered the entire voucher workspace on every keystroke.
  useEffect(() => {
    if (voucherIdToEdit || (activeTab !== "payment" && activeTab !== "receipt")) return;
    schedulePaymentSave(draftWithCurrency(form.getValues(), postingCurrency));
    const subscription = form.watch(() => schedulePaymentSave(draftWithCurrency(form.getValues(), postingCurrency)));
    return () => subscription.unsubscribe();
  }, [activeTab, form, schedulePaymentSave, voucherIdToEdit, postingCurrency]);

  return {
    form,
    fieldArray,
    entries,
    watchedEntries,
    total,
    postedEffect,
    postingCurrency,
    postingRate,
    draft: { hasDraft, age: draftAge, data: draft?.data, discard: () => void discardDraft() },
  };
}
