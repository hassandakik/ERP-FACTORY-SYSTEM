import type { KeyboardEvent } from "react";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

export function navigateQuantity(e: KeyboardEvent<HTMLInputElement>) {
  e.stopPropagation();
  if (
    !["ArrowUp", "ArrowDown", locationInventoryText("location-inventory.enter")].includes(e.key) ||
    e.nativeEvent.isComposing
  )
    return;
  e.preventDefault();
  const field = e.currentTarget;
  const inputs = Array.from(
    field.closest("table")?.querySelectorAll<HTMLInputElement>("input[data-mhd-qty]:enabled") ?? []
  );
  const next = inputs[inputs.indexOf(field) + (e.key === "ArrowUp" ? -1 : 1)];
  next?.focus();
  next?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

/** A quantity box takes whole numbers only, with the number keys on a phone. */
export const WHOLE_NUMBER_INPUT = { type: "text", inputMode: "numeric", autoComplete: "off", maxLength: 9 } as const;
