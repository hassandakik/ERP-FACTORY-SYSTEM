import * as React from "react";
import { NumericInput, type NumericInputProps } from "@/components/ui/numeric-input";

/**
 * Decimal amount field on the shared NumericInput: a text input with the
 * decimal keypad, so arrow keys and the scroll wheel can never step a focused
 * financial value. `preventArrowStep` is kept for existing callers; stepping
 * is always off now.
 */
export type DecimalInputProps = NumericInputProps & {
  preventArrowStep?: boolean;
};

export const DecimalInput = React.forwardRef<HTMLInputElement, DecimalInputProps>(
  ({ step = "0.01", preventArrowStep: _preventArrowStep, ...props }, ref) => (
    <NumericInput {...props} ref={ref} step={step} />
  )
);
DecimalInput.displayName = "DecimalInput";

/**
 * Amount input, still controlled by the calling form. No conversion,
 * rounding, parsing or submission is performed by this component.
 */
export const MoneyInput = React.forwardRef<HTMLInputElement, DecimalInputProps>(
  ({ min = "0", step = "0.01", ...props }, ref) => <DecimalInput {...props} ref={ref} min={min} step={step} />
);
MoneyInput.displayName = "MoneyInput";
