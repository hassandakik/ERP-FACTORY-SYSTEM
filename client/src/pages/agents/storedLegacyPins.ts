// Extracted from ./useGlobalLedger.ts
import { parseGlobalLedgerAccountKey } from "@shared/globalLedgerPolicy";

export function storedLegacyPins(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(value)) return [];
    return [
      ...new Set(
        value.flatMap((item) => {
          const parsed = parseGlobalLedgerAccountKey(item);
          return parsed ? [parsed.key] : [];
        })
      ),
    ];
  } catch {
    return [];
  }
}
