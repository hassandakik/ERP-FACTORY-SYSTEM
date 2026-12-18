import { JournalFormView } from "./journalform/JournalFormView";
import { useJournalFormModel } from "./journalform/useJournalFormModel";
import type { JournalFormProps } from "./journalform/types";

export function JournalForm(props: JournalFormProps) {
  const model = useJournalFormModel(props);
  // The point-of-sale screen runs the journal model without showing its form.
  if (props.isPOS) return null;
  return <JournalFormView model={model} />;
}
