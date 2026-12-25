// Extracted from ./VoucherEntriesTableSection.tsx and ./VoucherEntriesTable.tsx: labelled controls of one entry row.
import type { FocusEvent, KeyboardEvent } from "react";
import type { UseFormReturn } from "react-hook-form";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

interface EntryCellProps {
  form: UseFormReturn<VoucherFormData>;
  index: number;
}

export function VoucherAmountInputCell({
  form,
  index,
  onKeyDown,
  onBlur,
  onFocus,
}: EntryCellProps & {
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>, index: number) => void;
  onBlur: (event: FocusEvent<HTMLInputElement>, index: number) => void;
  onFocus: () => void;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <FormField
      control={form.control}
      name={`entries.${index}.amount`}
      render={({ field }) => (
        <FormItem>
          <FormControl>
            <NumericInput
              {...field}
              step="0.01"
              placeholder="0.00"
              className="font-mono tabular-nums text-end h-8"
              aria-label={t("vouchers.amountLine", { value: String(index + 1) })}
              data-testid={`input-amount-${index}`}
              onKeyDown={(event) => onKeyDown(event, index)}
              onBlur={(event) => onBlur(event, index)}
              onFocus={onFocus}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function VoucherNarrationInputCell({ form, index }: EntryCellProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <FormField
      control={form.control}
      name={`entries.${index}.narration`}
      render={({ field }) => (
        <FormItem>
          <FormControl>
            <Input
              {...field}
              placeholder={t("vouchers.optionalNote")}
              className="text-sm h-8"
              aria-label={t("vouchers.narrationLine", { value: String(index + 1) })}
              data-testid={`input-narration-${index}`}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** The icon-only remove button of an entry row, named for screen readers. */
export function VoucherRemoveEntryButton({
  index,
  onRemove,
  testId,
  className,
  iconClassName,
}: {
  index: number;
  onRemove: (index: number) => void;
  testId: string;
  className?: string;
  iconClassName: string;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      onClick={(event) => {
        // The mobile entry card opens its editor on click; removing must not.
        event.stopPropagation();
        onRemove(index);
      }}
      aria-label={t("vouchers.removeLine", { value: String(index + 1) })}
      data-testid={testId}
    >
      <X className={iconClassName} aria-hidden="true" />
    </Button>
  );
}
