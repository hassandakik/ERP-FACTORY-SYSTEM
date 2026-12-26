// The DR/CR picker of a journal line, shared by the desktop row and the mobile card.
import type { KeyboardEvent } from "react";
import { FormControl } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

/** Debit lines read green and credit lines red in the desktop grid. */
export function journalTypeToneClass(type: string): string {
  return type === "DR"
    ? "bg-success-soft text-success-soft-foreground border-success-soft-border"
    : "bg-destructive-soft text-destructive-soft-foreground border-destructive-soft-border";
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
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <Select value={value} onValueChange={(next) => (next === "DR" || next === "CR") && onChange(next)}>
      <FormControl>
        <SelectTrigger
          className={className}
          aria-label={t("vouchers.drOrCrLine", { line })}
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
