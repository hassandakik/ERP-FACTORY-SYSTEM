import { useLayoutEffect, useRef } from "react";
import { useUnsavedEdits } from "@/hooks/use-unsaved-edits";

function voucherFields(root: Element) {
  const fields = root.querySelectorAll(
    'input,textarea,select,[contenteditable="true"],button[role="combobox"],[role="switch"],[role="checkbox"]'
  );
  return Array.from(fields).flatMap((field) => {
    if (field.closest('[role="dialog"],[role="alertdialog"],[role="search"],[role="searchbox"]')) return [];
    if (
      field.matches('[type="search"],[type="password"],[type="hidden"],[data-testid*="search"],[data-testid*="filter"]')
    )
      return [];
    // Journal pickers show temporary search text on focus, even before a selection changes.
    const account = field.getAttribute("data-voucher-account");
    if (account !== null) return [account];
    if (field instanceof HTMLInputElement && ["checkbox", "radio"].includes(field.type)) return [String(field.checked)];
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)
      return [field.value];
    return [field.getAttribute("aria-checked") ?? field.textContent ?? ""];
  });
}

// Voucher types share the action bar but use different row models. Compare
// their editable controls on Escape, never on every keystroke.
export function useVoucherEditGuard(saving: boolean) {
  const bar = useRef<HTMLDivElement>(null);
  const original = useRef<string | null>(null);
  useLayoutEffect(() => {
    const root = bar.current?.closest("form") ?? bar.current?.closest("#main-content");
    if (!root) return;
    const capture = (event: Event) => {
      if (original.current !== null || (event instanceof KeyboardEvent && event.key === "Escape")) return;
      original.current = JSON.stringify(voucherFields(root));
    };
    const reset = () => {
      original.current = null;
    };
    const events = ["pointerdown", "focusin", "beforeinput", "keydown", "click"];
    for (const name of events) root.addEventListener(name, capture, true);
    root.addEventListener("reset", reset);
    return () => {
      for (const name of events) root.removeEventListener(name, capture, true);
      root.removeEventListener("reset", reset);
    };
  }, [bar]);
  useUnsavedEdits(() => {
    const root = bar.current?.closest("form") ?? bar.current?.closest("#main-content");
    return (
      saving || Boolean(root && original.current !== null && original.current !== JSON.stringify(voucherFields(root)))
    );
  });
  return bar;
}
