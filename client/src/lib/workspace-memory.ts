// Browsing values only. Bound both the number and approximate size of retained
// values. Avoid serializing drafts or writing anything to browser storage.
const MAX_FIELDS = 2000;
const MAX_FIELD_UNITS = 32768;
const MAX_TOTAL_UNITS = 512 * 1024;
const fields = new Map<string, { entry: string; value: unknown; units: number }>();
let total = 0;

function* members(value: object): Generator<unknown> {
  if (value instanceof Set || value instanceof Map || Array.isArray(value)) {
    yield* value;
    return;
  }
  if (value instanceof Date) return;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Unsupported view value");
  for (const key in value) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
    yield key;
    yield (value as Record<string, unknown>)[key];
  }
}

// Stop walking oversized collections early. Cycles and deep structures are
// skipped, leaving normal React state available while the page is mounted.
function estimate(value: unknown, remaining: number, depth = 0): number {
  if (remaining < 0 || depth > 12) return Infinity;
  if (typeof value === "string") return value.length + 8;
  if (typeof value === "function" || typeof value === "symbol") return Infinity;
  if (!value || typeof value !== "object") return 8;
  let units = 32;
  for (const item of members(value)) {
    units += estimate(item, remaining - units, depth + 1);
    if (units > remaining) return Infinity;
  }
  return units;
}

function remove(key: string) {
  const field = fields.get(key);
  if (field) total -= field.units;
  fields.delete(key);
}

export function readViewField<T>(key: string | null, initial: T | (() => T)): T {
  const field = key && fields.get(key);
  if (field) return field.value as T;
  return typeof initial === "function" ? (initial as () => T)() : initial;
}

export function saveViewField(entry: string, key: string, value: unknown) {
  remove(key);
  let units: number;
  try {
    units = key.length + estimate(value, MAX_FIELD_UNITS);
  } catch {
    return;
  }
  if (units > MAX_FIELD_UNITS) return;
  fields.set(key, { entry, value, units });
  total += units;
  while (fields.size > MAX_FIELDS || total > MAX_TOTAL_UNITS) {
    const oldest = fields.keys().next().value;
    if (oldest === undefined) break;
    remove(oldest);
  }
}

export function clearViewFields() {
  fields.clear();
  total = 0;
}

export function forgetViewFields(matches: (entry: string) => boolean) {
  for (const [key, field] of fields) if (matches(field.entry)) remove(key);
}

// History IDs increase within a single installation. Pushing after Back
// replaces the entire forward branch, including visits with identical URLs.
type PruneListener = (abandoned: (key: string) => boolean) => void;
const listeners = new Set<PruneListener>();

export function onForwardPruned(listener: PruneListener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function pruneForward(scope: string | undefined, from: string | undefined, to: string | undefined) {
  if (!scope || !from || !to || Number(to) <= Number(from) + 1) return;
  const abandoned = (key: string) => {
    const id = Number(key.slice(scope.length + 1));
    return key.startsWith(scope + ":") && id > Number(from) && id < Number(to);
  };
  forgetViewFields(abandoned);
  for (const listener of listeners) listener(abandoned);
}
