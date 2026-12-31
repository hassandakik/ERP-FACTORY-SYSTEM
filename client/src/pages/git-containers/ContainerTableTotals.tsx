/** The money totals under the Containers OTW table: cost, transport fee and duty, whichever are shown. */
import { TableTotals } from "@/components/ui/table-totals";
import { OTW_COLS, type OtwColId } from "./gitContainerTypes";

/** Totals of every container in the list, already formatted, by column. */
export type ContainerColumnTotals = Partial<Record<OtwColId, string>>;

/** The row number and the container number stand before the columns that can be hidden. */
const FIXED_COLUMNS = 2;

export function ContainerTableTotals({
  colVis,
  totals,
}: {
  colVis: Record<OtwColId, boolean>;
  totals: ContainerColumnTotals;
}) {
  const shown = OTW_COLS.filter(({ id }) => colVis[id]).map(({ id }) => totals[id] ?? null);
  const first = shown.findIndex((total) => total !== null);
  if (first < 0) return null;
  const last = shown.findLastIndex((total) => total !== null);
  return (
    <TableTotals
      labelSpan={FIXED_COLUMNS + first}
      totals={shown.slice(first, last + 1)}
      trailing={shown.length - last - 1}
    />
  );
}
