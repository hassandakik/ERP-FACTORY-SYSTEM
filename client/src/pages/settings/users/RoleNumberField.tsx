import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";

/** A labelled whole-number field of the role editor; an empty field reports undefined. */
export function RoleNumberField({
  id,
  label,
  onChange,
  children,
  ...input
}: {
  id: string;
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min: number;
  max?: number;
  placeholder: string;
  children?: ReactNode;
  "data-testid": string;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} className="text-sm">
        {label}
      </Label>
      <NumericInput
        id={id}
        {...input}
        value={input.value ?? ""}
        onChange={(e) => onChange(e.target.value ? parseInt(e.target.value) : undefined)}
        className="h-11 text-base sm:text-sm"
      />
      {children && <p className="text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}
