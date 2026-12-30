import { NumericInput, type NumericInputProps } from "@/components/ui/numeric-input";

/** Keep API values exact and remove only insignificant decimal zeros from the editor display. */
export function OrderNumericInput({ value, ...props }: NumericInputProps) {
  const displayed = typeof value === "string" ? value.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1") : value;
  return <NumericInput {...props} value={displayed} />;
}
