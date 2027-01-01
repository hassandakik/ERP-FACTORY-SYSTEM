/** The shared account picker as a FormDialog field: label, picker and error message tied together. */
import type { Control, FieldPath, FieldValues } from "react-hook-form";

import { UnifiedAccountPicker, type AccountPickerChoice } from "@/components/accounts/UnifiedAccountPicker";
import { FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export function FormAccountField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  options,
  placeholder,
  testId,
  className,
  onValueChange,
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  required?: boolean;
  options: readonly AccountPickerChoice[];
  placeholder?: string;
  testId?: string;
  className?: string;
  /** Runs after the form value changes (to update dependent fields). */
  onValueChange?: (value: string) => void;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel className={cn(required && "after:ms-0.5 after:text-destructive after:content-['*']")}>
            {label}
          </FormLabel>
          <UnifiedAccountPicker
            options={options}
            value={field.value ?? ""}
            onChange={(value) => {
              field.onChange(value);
              onValueChange?.(value);
            }}
            placeholder={placeholder}
            testId={testId}
            ariaLabel={label}
          />
          <FormMessage data-i18n-ui="" />
        </FormItem>
      )}
    />
  );
}
