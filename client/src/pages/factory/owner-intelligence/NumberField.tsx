import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { cn } from "@/lib/utils";

type Props = {
  label: ReactNode;
  value: number | null;
  onChange: (value: number | null) => void;
  hint?: ReactNode;
  unit?: string;
  min?: number;
  max?: number;
  whole?: boolean;
  disabled?: boolean;
  className?: string;
  "data-testid"?: string;
};

/** A labelled number; an empty box means "not set", which is different from zero. */
export function NumberField({
  label,
  value,
  onChange,
  hint,
  unit,
  min = 0,
  max,
  whole = false,
  disabled,
  className,
  "data-testid": testId,
}: Props) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <Label htmlFor={id} className="text-sm">
        {label}
        {unit && <span className="ms-1 text-xs font-normal text-muted-foreground">({unit})</span>}
      </Label>
      <NumericInput
        id={id}
        value={value ?? ""}
        min={min}
        max={max}
        allowDecimal={!whole}
        disabled={disabled}
        className="h-9"
        onChange={(event) => {
          const text = event.target.value;
          const next = Number(text);
          if (text === "") onChange(null);
          else if (Number.isFinite(next)) onChange(next);
        }}
        data-testid={testId}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
