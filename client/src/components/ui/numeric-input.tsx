import * as React from "react";
import { Input } from "@/components/ui/input";
import {
  draftMatchesValue,
  inferAllowDecimal,
  inferAllowNegative,
  numericPattern,
  numericValueToText,
  rangeMessage,
  sanitizeNumericText,
} from "@/components/ui/numeric-input-value";

function dropTrailingPoint(input: HTMLInputElement) {
  if (input.value.endsWith(".")) input.value = input.value.slice(0, -1);
}

/** The parent of a whole-number field is told "4" while the field still shows "4.". */
function reportWithoutPoint(input: HTMLInputElement, allowDecimal: boolean, report: () => void) {
  if (allowDecimal) return report();
  const shown = input.value;
  dropTrailingPoint(input);
  report();
  if (input.value !== shown) input.value = shown;
}

/** On leaving the field nothing is being typed any more: there is no draft, and no point left without decimals. */
function leaveField(input: HTMLInputElement, keepsText: boolean): null {
  if (!keepsText) dropTrailingPoint(input);
  return null;
}

export type NumericInputProps = Omit<React.ComponentProps<typeof Input>, "type"> & {
  /** Defaults to true unless `min` is zero or more. */
  allowNegative?: boolean;
  /** Defaults to true unless `step` is a whole number. */
  allowDecimal?: boolean;
};

/**
 * Number entry that phones can type into: a text input with the decimal (or
 * numeric) keypad, so iOS shows the number pad, scrolling over the field never
 * changes the value, and French/Arabic separators and digits are accepted.
 *
 * It is a drop-in for `<Input type="number">`: `onChange` still receives the
 * input event and `event.target.value` is a plain number string ("12.5", "-3",
 * "" or a partial "1."). Controlled fields whose parent stores a parsed number
 * keep showing what is being typed (so "1." is not swallowed) until the field
 * loses focus. `min`/`max` are still enforced through the constraint
 * validation API, as they were for the number input.
 */
export const NumericInput = React.forwardRef<HTMLInputElement, NumericInputProps>(
  (
    {
      allowNegative,
      allowDecimal,
      inputMode,
      pattern,
      autoComplete = "off",
      value,
      min,
      max,
      step,
      onChange,
      onBlur,
      ...props
    },
    forwardedRef
  ) => {
    const rules = {
      allowNegative: allowNegative ?? inferAllowNegative(min),
      allowDecimal: allowDecimal ?? inferAllowDecimal(step),
    };
    const innerRef = React.useRef<HTMLInputElement | null>(null);
    const [draft, setDraft] = React.useState<string | null>(null);
    const controlled = value !== undefined;
    const valueText = numericValueToText(value);
    const shown = controlled && draft !== null && draftMatchesValue(draft, valueText) ? draft : valueText;

    const setRef = React.useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef]
    );

    React.useEffect(() => {
      const node = innerRef.current;
      if (node) node.setCustomValidity(rangeMessage(node.value, min, max));
    });

    return (
      <Input
        {...props}
        ref={setRef}
        type="text"
        inputMode={inputMode ?? (rules.allowDecimal ? "decimal" : "numeric")}
        pattern={pattern ?? numericPattern(rules)}
        autoComplete={autoComplete}
        min={min}
        max={max}
        step={step}
        {...(controlled ? { value: shown } : {})}
        onChange={(event) => {
          const input = event.currentTarget;
          const raw = input.value;
          const clean = sanitizeNumericText(raw, rules);
          if (clean !== raw) {
            const caret = input.selectionStart ?? raw.length;
            const nextCaret = Math.max(0, Math.min(clean.length, caret + clean.length - raw.length));
            input.value = clean;
            try {
              input.setSelectionRange(nextCaret, nextCaret);
            } catch {
              /* selection is not supported on every input state */
            }
          }
          input.setCustomValidity(rangeMessage(clean, min, max));
          if (controlled) setDraft(clean);
          reportWithoutPoint(input, rules.allowDecimal, () => onChange?.(event));
        }}
        onBlur={(event) => {
          setDraft(leaveField(event.currentTarget, controlled || rules.allowDecimal));
          onBlur?.(event);
        }}
      />
    );
  }
);
NumericInput.displayName = "NumericInput";
