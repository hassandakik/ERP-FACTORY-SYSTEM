import { sha256Hex } from "../../lib/sha256";

export function stable(child: unknown): unknown {
  if (Array.isArray(child)) return child.map(stable);
  if (child && typeof child === "object")
    return Object.fromEntries(
      Object.entries(child as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stable(item)])
    );
  return child;
}

export function linkedRevision(kind: "purchase" | "receipt", value: unknown): string {
  return `hmd-linked-${kind === "receipt" ? "receipt-" : ""}${sha256Hex(JSON.stringify(stable(value)))}`;
}

export function sameEffect(left: unknown, right: unknown): boolean {
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}
