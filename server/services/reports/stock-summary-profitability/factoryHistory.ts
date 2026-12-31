/** Factory rows as they were at the start and at the end of the period, undone from the recorded changes. */
export type FactoryState = Readonly<Record<string, string | null>>;

/** A recorded change of the columns the report uses, oldest first. */
export interface FactoryChange {
  recordId: number;
  /** S: copied when the history began. I, U, D: inserted, updated, deleted. */
  op: "S" | "I" | "U" | "D";
  /** Company-local day on which it was recorded. */
  day: string;
  afterPeriod: boolean;
  /** The columns that changed, as they were before; the whole row for a deletion. */
  before: FactoryState | null;
}

/** One change within the period, with the row on both sides of it. */
export interface FactoryStep {
  recordId: number;
  day: string;
  before: FactoryState | null;
  after: FactoryState | null;
}

export interface FactoryTable {
  current: Map<number, FactoryState>;
  opening: Map<number, FactoryState>;
  closing: Map<number, FactoryState>;
  /** Oldest first. */
  steps: FactoryStep[];
}

function undo(state: FactoryState | undefined, change: FactoryChange): FactoryState | null {
  if (change.op === "S") return state ?? null;
  if (change.op === "I") return null;
  if (change.op === "D") {
    if (!change.before) throw new Error("STOCK_REPORT_FACTORY_HISTORY_INCOMPLETE");
    return change.before;
  }
  if (!state) throw new Error("STOCK_REPORT_FACTORY_HISTORY_INCOMPLETE");
  return { ...state, ...change.before };
}

export function rewindFactoryTable(
  current: ReadonlyMap<number, FactoryState>,
  changes: readonly FactoryChange[]
): FactoryTable {
  const state = new Map(current);
  const steps: FactoryStep[] = [];
  let closing: Map<number, FactoryState> | null = null;
  for (const change of [...changes].reverse()) {
    if (!change.afterPeriod) closing ??= new Map(state);
    const after = state.get(change.recordId);
    const before = undo(after, change);
    if (before) state.set(change.recordId, before);
    else state.delete(change.recordId);
    if (!change.afterPeriod) steps.push({ recordId: change.recordId, day: change.day, before, after: after ?? null });
  }
  return { current: new Map(current), opening: state, closing: closing ?? new Map(state), steps: steps.reverse() };
}
