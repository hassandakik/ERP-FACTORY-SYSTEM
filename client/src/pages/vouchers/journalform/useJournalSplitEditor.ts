import { useSplitVoucherForm } from "../useSplitVoucherForm";
import { journalSplitSource } from "../splitVoucherEditorSource";
import { emptyJournal } from "./useJournalFormState";
import type { useJournalFormModel } from "./useJournalFormModel";

export function useJournalSplitEditor(model: ReturnType<typeof useJournalFormModel>) {
  const split = useSplitVoucherForm({
    companyId: model.selectedCompany?.id ?? 0,
    voucherType: "Journal",
    editId: model.voucherIdToEdit,
    available: true,
    supported: model.money.currency === "USD" && !model.journalEffectiveDate,
    source: journalSplitSource(model.journalForm.watch()),
    onSaved: () => {
      model.journalForm.reset(emptyJournal());
      void model.discardJournalDraft();
    },
  });
  const submit: typeof model.onJournalSubmit = async (data) => {
    if (split.enabled) split.submit(journalSplitSource(data));
    else await model.onJournalSubmit(data);
  };

  const editorModel = split.enabled
    ? { ...model, journalBalances: { ...model.journalBalances, getNewBalance: () => undefined } }
    : model;
  return { split, submit, editorModel };
}
