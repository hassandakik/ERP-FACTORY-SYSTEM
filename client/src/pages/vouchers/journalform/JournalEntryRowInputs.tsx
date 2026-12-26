// Extracted from ./JournalEntriesEditorSection.tsx
import { FormField, FormItem, FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { focusInput, type Model } from "./journalEntryInputs";
import { JournalTypeSelect, journalTypeToneClass } from "./JournalTypeSelect";

export function JournalEntryRowInputs({
  journalForm,
  index,
  handleJournalTypeChange,
  journalFields,
}: {
  journalForm: Model["journalForm"];
  index: number;
  handleJournalTypeChange: Model["handleJournalTypeChange"];
  journalFields: Model["journalFields"];
}) {
  return (
    <td className="p-2">
      <FormField
        control={journalForm.control}
        name={`entries.${index}.type`}
        render={({ field: typeField }) => (
          <FormItem>
            <JournalTypeSelect
              value={typeField.value}
              onChange={(type) => handleJournalTypeChange(index, type)}
              line={index + 1}
              testId={`input-journal-type-${index}`}
              className={cn("w-20 text-center font-semibold border", journalTypeToneClass(typeField.value))}
              onKeyDown={(event) => {
                if ((event.key === "Tab" && !event.shiftKey) || event.key === "ArrowRight") {
                  event.preventDefault();
                  focusInput(`[data-testid="input-journal-account-${index}"]`);
                } else if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  focusInput(`[data-testid="input-journal-amount-${index}"]`, true);
                } else if (event.key === "ArrowUp" && index > 0) {
                  event.preventDefault();
                  focusInput(`[data-testid="input-journal-type-${index - 1}"]`);
                } else if (event.key === "ArrowDown" && index < journalFields.length - 1) {
                  event.preventDefault();
                  focusInput(`[data-testid="input-journal-type-${index + 1}"]`);
                }
              }}
            />
            <FormMessage />
          </FormItem>
        )}
      />
    </td>
  );
}
