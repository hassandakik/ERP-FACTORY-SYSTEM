// Extracted from ./JournalEntriesEditorSection.tsx: the column headings of the journal grid.
const HEADING = "px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide";

export function JournalEntriesTableHead() {
  return (
    <thead className="bg-muted/40">
      <tr className="h-9">
        <th className={`text-start ${HEADING} w-[10%]`}>DR/CR</th>
        <th className={`text-start ${HEADING} w-[35%]`}>Account</th>
        <th className={`text-end ${HEADING} w-[20%]`}>Amount</th>
        <th className={`text-start ${HEADING} w-[28%]`}>Narration</th>
        <th className="w-[7%]">
          <span className="sr-only">Remove</span>
        </th>
      </tr>
    </thead>
  );
}
