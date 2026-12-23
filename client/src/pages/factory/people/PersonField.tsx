import type { ChangeEvent, ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";

type PersonFieldProps = Pick<ComponentProps<typeof NumericInput>, "min" | "placeholder"> & {
  /** Also the field's test id. */
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  type?: "date";
  /** Given for amounts, which use the number keypad. */
  step?: string;
  className?: string;
};

/** One labelled box of a worker or employee form. */
export function PersonField({ id, label, onValueChange, step, className, ...input }: PersonFieldProps) {
  const field = {
    ...input,
    id,
    onChange: (event: ChangeEvent<HTMLInputElement>) => onValueChange(event.target.value),
    "data-testid": id,
  };
  return (
    <div className={className ?? "space-y-1"}>
      <Label className="text-xs" htmlFor={id}>
        {label}
      </Label>
      {step ? <NumericInput step={step} {...field} /> : <Input {...field} />}
    </div>
  );
}
