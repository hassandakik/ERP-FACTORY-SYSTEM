import { useId, type ComponentProps, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { Textarea } from "@/components/ui/textarea";

interface Labelled {
  label: ReactNode;
  /** Classes of the element around the label and the field. */
  wrapperClassName?: string;
}

/** An input under its own label; children (a hint, an error) come after the input. */
export function LabelledInput({
  label,
  wrapperClassName = "space-y-2",
  children,
  ...input
}: ComponentProps<typeof Input> & Labelled) {
  const id = useId();
  return (
    <div className={wrapperClassName}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...input} />
      {children}
    </div>
  );
}

/** A number input under its own label. */
export function LabelledNumericInput({
  label,
  wrapperClassName = "space-y-2",
  ...input
}: ComponentProps<typeof NumericInput> & Labelled) {
  const id = useId();
  return (
    <div className={wrapperClassName}>
      <Label htmlFor={id}>{label}</Label>
      <NumericInput id={id} {...input} />
    </div>
  );
}

/** A multi-line text field under its own label. */
export function LabelledTextarea({
  label,
  wrapperClassName = "space-y-2",
  ...input
}: ComponentProps<typeof Textarea> & Labelled) {
  const id = useId();
  return (
    <div className={wrapperClassName}>
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} {...input} />
    </div>
  );
}
