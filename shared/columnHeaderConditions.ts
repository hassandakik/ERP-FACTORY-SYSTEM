export type HeaderKind = "text" | "number" | "date";
export type HeaderOperator = "contains" | "equals" | "gte" | "lte" | "between" | "gt" | "lt";
export type HeaderCondition = { operator: HeaderOperator; value: string; end?: string };

export const headerOperators: Record<HeaderKind, readonly HeaderOperator[]> = {
  text: ["contains", "equals"],
  number: ["equals", "gte", "lte", "between"],
  date: ["equals", "gte", "lte", "between"],
};

/** Strict comparisons are opt-in; legacy server contracts retain their original operators. */
export function headerOperatorsFor(kind: HeaderKind, strictComparisons = false): readonly HeaderOperator[] {
  return strictComparisons && kind !== "text"
    ? [...headerOperators[kind], "gt", "lt"]
    : headerOperators[kind];
}

export function parseHeaderOperand(kind: HeaderKind, raw: string): string | number | null {
  if (!raw.length || [...raw].some((character) => character.charCodeAt(0) <= 31 || character.charCodeAt(0) === 127)) {
    return null;
  }
  if (kind === "text") return raw.toLowerCase();
  if (kind === "number") {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw.startsWith("0000")) return null;
  const date = new Date(raw + "T00:00:00Z");
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === raw ? raw : null;
}

export function parseHeaderCondition(kind: HeaderKind, input: unknown, strictComparisons = false): HeaderCondition | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { operator, value, end } = input as HeaderCondition;
  if (!headerOperatorsFor(kind, strictComparisons).includes(operator) || typeof value !== "string" || value.length > 160) return null;
  const low = parseHeaderOperand(kind, value);
  if (low === null) return null;
  if (operator !== "between") return end === undefined ? { operator, value } : null;
  const high = typeof end === "string" && end.length <= 160 ? parseHeaderOperand(kind, end) : null;
  return high !== null && high >= low ? { operator, value, end } : null;
}

export function matchesHeaderCondition(kind: HeaderKind, raw: string | null, rule: HeaderCondition): boolean {
  if (raw === null) return false;
  const actual = parseHeaderOperand(kind, raw);
  const value = parseHeaderOperand(kind, rule.value);
  if (actual === null || value === null) return false;
  switch (rule.operator) {
    case "contains":
      return typeof actual === "string" && actual.includes(String(value));
    case "equals":
      return actual === value;
    case "gt":
      return actual > value;
    case "lt":
      return actual < value;
    case "gte":
      return actual >= value;
    case "lte":
      return actual <= value;
    case "between": {
      const high = rule.end === undefined ? null : parseHeaderOperand(kind, rule.end);
      return high !== null && actual >= value && actual <= high;
    }
  }
}
