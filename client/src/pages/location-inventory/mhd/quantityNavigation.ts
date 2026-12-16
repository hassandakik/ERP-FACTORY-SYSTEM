import type { KeyboardEvent } from "react";

export function navigateQuantity(e: KeyboardEvent<HTMLInputElement>) {
  e.stopPropagation();
  if (!["ArrowUp", "ArrowDown", "Enter"].includes(e.key) || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const field = e.currentTarget;
  const inputs = Array.from(
    field.closest("table")?.querySelectorAll<HTMLInputElement>("input[data-mhd-qty]:enabled") ?? []
  );
  const next = inputs[inputs.indexOf(field) + (e.key === "ArrowUp" ? -1 : 1)];
  next?.focus();
  next?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}
