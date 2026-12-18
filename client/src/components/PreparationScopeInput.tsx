import type { ComponentProps, Dispatch, SetStateAction } from "react";
import { Input } from "@/components/ui/input";

/** Text representation of an exact offline scope filter. Validation and number
 * conversion remain in the preparation draft's serializer. */
export function PreparationScopeInput<K extends string, T extends Record<K, string>>({
  draft,
  field,
  label,
  className,
  invalidate,
  ...input
}: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "className"> & {
  draft: readonly [T, Dispatch<SetStateAction<T>>];
  field: K;
  label: string;
  className: string;
  invalidate?: (saved: boolean) => void;
}) {
  const [value, setValue] = draft;
  return (
    <label className={className}>
      {label}
      <Input
        {...input}
        value={value[field]}
        onChange={(event) => {
          invalidate?.(false);
          setValue((previous) => ({ ...previous, [field]: event.target.value }));
        }}
      />
    </label>
  );
}
