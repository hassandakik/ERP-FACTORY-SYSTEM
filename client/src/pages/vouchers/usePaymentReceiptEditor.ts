// The Payment/Receipt voucher editor: state and data, the account picker, and posting,
// returned as one grouped contract (paymentReceiptEditorTypes.ts).
import type { Account } from "@/components/AccountSidebar";
import { useToast } from "@/hooks/use-toast";
import { restoredDraftValues } from "./paymentReceiptSubmission";
import { usePaymentReceiptBase } from "./usePaymentReceiptBase";
import { usePaymentReceiptPicker } from "./usePaymentReceiptPicker";
import { usePaymentReceiptPosting } from "./usePaymentReceiptPosting";
import type { PaymentReceiptEditor } from "./paymentReceiptEditorTypes";
import { voucherMoney } from "./voucherMoney";
import type { VoucherWorkspaceShell } from "./useVoucherWorkspaceShell";

export type { PaymentReceiptEditor, CreateAccountTab } from "./paymentReceiptEditorTypes";

export function usePaymentReceiptEditor(shell: VoucherWorkspaceShell): PaymentReceiptEditor {
  const { toast } = useToast();
  const base = usePaymentReceiptBase(shell);
  const { form: f, queries, createAccountContext, setCreateAccountContext } = base;
  const { paymentAccount, picker, filteredSidebarAccounts } = usePaymentReceiptPicker({
    form: f,
    state: base.picker,
    sidebarAccounts: queries.sidebarAccounts,
    allAccounts: queries.allAccounts,
    bankAccounts: queries.bankAccounts,
    selectedCompany: shell.selectedCompany,
    toast,
  });
  const posting = usePaymentReceiptPosting({
    shell,
    form: f,
    paymentAccount,
    payFromAccounts: queries.payFromAccounts,
    rate: base.rate,
    printRef: base.printRef,
    toast,
    setWhatsAppPrompt: base.whatsappPrompt.setPrompt,
  });

  return {
    form: f.form,
    fieldArray: f.fieldArray,
    entries: f.entries,
    total: f.total,
    money: voucherMoney(f.postingCurrency, f.postingRate),
    originalTotal: f.originalTotal,
    editVoucherId: base.editVoucherId,
    voucherNumber: queries.voucherToEdit?.voucherNumber,
    accounts: {
      all: queries.allAccounts,
      payFrom: queries.payFromAccounts,
      paymentPayFrom: posting.paymentPayFromAccounts,
      sidebar: queries.sidebarAccounts,
      filteredSidebar: filteredSidebarAccounts,
      loadFailed: Boolean(queries.bankAccountsError || queries.ledgerAccountsError || queries.sidebarAccountsError),
      retryLoad: () => {
        void queries.refetchBankAccounts();
        void queries.refetchLedgerAccounts();
        void queries.refetchSidebarAccounts();
      },
      requestPickers: base.requestPickers,
      setLiveSearch: queries.setLiveAccountSearch,
    },
    paymentAccount,
    picker,
    rate: { ...base.rate, postingCurrency: f.postingCurrency, postingRate: f.postingRate },
    draft: {
      age: f.draft.hasDraft && !shell.voucherIdToEdit ? f.draft.age : null,
      restore: () => {
        const values = restoredDraftValues(f.draft.data, f.postingCurrency);
        if (values) f.form.reset(values);
        f.draft.discard();
      },
      discard: f.draft.discard,
    },
    fx: posting.fx,
    intercompanyDetails: posting.intercompanyDetails,
    submit: posting.submit,
    output: posting.output,
    createAccount: {
      isOpen: createAccountContext !== null,
      open: (tab, rowIndex) => setCreateAccountContext({ tab, rowIndex }),
      close: () => setCreateAccountContext(null),
      onCreated: (account) => {
        if (!createAccountContext) return;
        if (createAccountContext.tab === "payment" || createAccountContext.tab === "receipt") {
          picker.selectAccount({ id: account.id, name: account.name, type: account.type as Account["type"], code: "" });
        }
        setCreateAccountContext(null);
      },
    },
    whatsappPrompt: base.whatsappPrompt,
  };
}
