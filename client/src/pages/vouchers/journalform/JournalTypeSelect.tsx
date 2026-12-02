// The DR/CR picker of a journal line, shared by the desktop row and the mobile card.
import type { KeyboardEvent } from "react";
import { FormControl } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Debit lines read green and credit lines red in the desktop grid. */
export function journalTypeToneClass(type: string): string {
  return type === "DR"
    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800"
    : "bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800";
}

export function JournalTypeSelect({
  value,
  onChange,
  line,
  testId,
  className,
  onKeyDown,
}: {
  value: string;
  onChange: (type: "DR" | "CR") => void;
  /** 1-based line number, used in the accessible name. */
  line: number;
  testId: string;
  className: string;
  onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => (next === "DR" || next === "CR") && onChange(next)}>
      <FormControl>
        <SelectTrigger
          className={className}
          aria-label={`DR or CR, line ${line}`}
          data-testid={testId}
          onKeyDown={onKeyDown}
        >
          <SelectValue placeholder="DR" />
        </SelectTrigger>
      </FormControl>
      <SelectContent>
        <SelectItem value="DR">DR</SelectItem>
        <SelectItem value="CR">CR</SelectItem>
      </SelectContent>
    </Select>
  );
}
