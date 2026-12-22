import { createHash } from "node:crypto";
import Decimal from "decimal.js";

export function stable(value: unknown): string {
  const normalized = (child: unknown): unknown => {
    if (Array.isArray(child)) return child.map(normalized);
    if (child && typeof child === "object") {
      return Object.fromEntries(
        Object.entries(child as Record<string, unknown>)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, item]) => [key, normalized(item)])
      );
    }
    return child;
  };
  return createHash("sha256")
    .update(JSON.stringify(normalized(value)))
    .digest("hex");
}

export function quantity(value: string): string {
  return new Decimal(value).toDecimalPlaces(3).toFixed(3);
}

export function money(value: string): string {
  return new Decimal(value).toDecimalPlaces(2).toFixed(2);
}

export function same(left: unknown, right: unknown): boolean {
  return stable(left) === stable(right);
}
