import { useState } from "react";

/**
 * Keep the in-progress number input text, including leading zeros, separate
 * from the numeric cart. Replacing a typed zero with an empty string before
 * the decimal point arrives can turn 0.03 into 3.
 */
export function usePosNumericDraft() {
  const [draft, setDraft] = useState<{ key: string; text: string } | null>(null);

  function valueFor(key: string, value: number): string | number {
    if (draft?.key === key && (Number.parseFloat(draft.text) || 0) === value) {
      return draft.text;
    }
    return value === 0 ? "" : value;
  }

  function remember(key: string, text: string) {
    setDraft({ key, text });
  }

  function clear(key: string) {
    setDraft((current) => (current?.key === key ? null : current));
  }

  return { valueFor, remember, clear };
}
