import type {
  StockDetailPeriod,
  StockDetailSection,
  StockReportDetail,
  StockReportDetailLine,
  StockReportDetailPeriod,
  StockReportReference,
} from "@shared/stockSummaryProfitability";
import { companyRows, type CompanyOutcome, type ReportItemFilter } from "./buildReport";
import { addSales, totalSales } from "./profitabilityMath";
import type { ReportAmount, ReportDirection, ReportLine, ReportPlace, ReportRow } from "./reportRow";
import {
  addAmounts,
  amountFlow,
  bucketBy,
  groupKey,
  itemKey,
  lineCategories,
  locationTotals,
  reportRows,
  totalRows,
} from "./reportTotals";

/** The row of the report that is opened. */
export type DetailRow =
  | { kind: "total" }
  | { kind: "group"; key: string }
  | { kind: "item"; companyId: number; key: string }
  | { kind: "company"; companyId: number }
  | { kind: "location"; companyId: number; locationId: number };

export interface DetailRequest {
  filter: ReportItemFilter;
  row: DetailRow;
  section: StockDetailSection;
  every: StockDetailPeriod;
  offset: number;
  limit: number;
  /** Companies whose sales are left out of the row, as in the report itself. */
  profitExcluded: ReadonlySet<number>;
}

export type DetailLine = { companyId: number; companyName: string; line: ReportLine };
type OpenedRow = { rows: ReportRow[]; lines: DetailLine[]; perLocation: boolean };

function belongsTo(row: DetailRow): (companyId: number, place: ReportPlace) => boolean {
  switch (row.kind) {
    case "total":
      return () => true;
    case "group":
      return (_companyId, place) => groupKey(place) === row.key;
    case "item":
      return (companyId, place) => itemKey(companyId, place) === row.key;
    case "company":
      return (companyId) => companyId === row.companyId;
    case "location":
      return (companyId, place) => companyId === row.companyId && place.locationId === row.locationId;
  }
}

/** The company and location views state a supplier partner's own margin; every other row leaves it out. */
function openRow(request: DetailRequest, outcomes: readonly CompanyOutcome[]): OpenedRow {
  const { row } = request;
  const belongs = belongsTo(row);
  const keepsSales = row.kind === "company" || row.kind === "location";
  const excluded = (companyId: number) => !keepsSales && request.profitExcluded.has(companyId);
  const opened: OpenedRow = { rows: [], lines: [], perLocation: row.kind === "location" };
  for (const outcome of outcomes) {
    const { companyId, name } = outcome.company;
    const found = companyRows(outcome, request.filter);
    const rows = found.rows.filter((entry) => belongs(companyId, entry.place));
    const lines = found.lines.filter((line) => belongs(companyId, line.place));
    opened.rows.push(...(excluded(companyId) ? rows.map((entry) => ({ ...entry, sales: addSales([]) })) : rows));
    for (const line of lines) {
      opened.lines.push({ companyId, companyName: name, line: excluded(companyId) ? { ...line, sales: null } : line });
    }
  }
  return opened;
}

const DIRECTIONS = {
  inwards: ["inwards", "internalIn"],
  outwards: ["outwards", "internalOut"],
  adjustments: ["adjustments"],
} as const satisfies Record<string, readonly ReportDirection[]>;
const SECTIONS = ["inwards", "outwards", "adjustments"] as const;

/** A transfer inside the selection moves nothing in a total, so only a location lists it. */
const counts = (opened: OpenedRow, line: ReportLine) => opened.perLocation || !line.direction.startsWith("internal");

function inSection(section: StockDetailSection, line: ReportLine): boolean {
  if (section === "all") return true;
  if (section === "profit") return line.sales !== null;
  return DIRECTIONS[section].some((direction) => direction === line.direction);
}

type UnitAmount = ReportAmount & { uom: string };
const perUnit = (amounts: readonly UnitAmount[]): UnitAmount[] =>
  [...bucketBy(amounts, (amount) => amount.uom)].map(([uom, bucket]) => ({ uom, ...addAmounts(bucket) }));

const PERIOD_LENGTH: Record<StockDetailPeriod, number> = { day: 10, month: 7, year: 4 };

/** Each period opens where the one before it closed, so the last one closes on the row's own balance. */
function periods(opened: OpenedRow, every: StockDetailPeriod): StockReportDetailPeriod[] {
  let held = perUnit(opened.rows.map((row) => ({ uom: row.place.uom, ...row.opening })));
  const buckets = bucketBy(opened.lines, ({ line }) => line.day.slice(0, PERIOD_LENGTH[every]));
  return [...buckets.keys()].sort().map((period) => {
    const byCompany = bucketBy(buckets.get(period) ?? [], (entry) => String(entry.companyId));
    const moved = [...byCompany.values()].flatMap((entries) =>
      reportRows(entries[0].companyId, { opening: [], lines: entries.map((entry) => entry.line) })
    );
    const opening = amountFlow(held);
    held = perUnit([...held, ...moved.map((row) => ({ uom: row.place.uom, ...row.closing }))]);
    return { period, ...totalRows(moved, opened.perLocation), opening, closing: amountFlow(held) };
  });
}

/** In a list of every movement what left the stock is negative, so the list adds up to the change in stock. */
function detailLine({ companyId, companyName, line }: DetailLine, section: StockDetailSection): StockReportDetailLine {
  const { place, sales } = line;
  const leaves = section === "all" && DIRECTIONS.outwards.some((direction) => direction === line.direction);
  const signed = (amount: ReportLine["value"]) => (leaves ? amount.negated() : amount).toFixed();
  const amounts = sales && totalSales([{ uom: place.uom, sales }]);
  return {
    ...{ key: `${companyId}:${line.direction}:${line.sourceKey}`, companyId, companyName, day: line.day },
    ...{ locationName: place.locationName, code: place.code, name: place.name, uom: place.uom },
    category: line.category,
    quantity: signed(line.quantity),
    value: signed(line.value),
    netSales: amounts?.netSales ?? null,
    costOfGoodsSold: amounts?.costOfGoodsSold ?? null,
    grossProfit: amounts?.grossProfit ?? null,
    references: [],
  };
}

/** What is behind one amount of the report, from the very lines the report was added up from. */
export async function buildReportDetail(
  request: DetailRequest,
  outcomes: readonly CompanyOutcome[],
  readReferences: (lines: readonly DetailLine[]) => Promise<ReadonlyMap<DetailLine, StockReportReference[]>>
): Promise<StockReportDetail> {
  const opened = openRow(request, outcomes);
  const counted = opened.lines.filter(({ line }) => counts(opened, line));
  const chosen = counted
    .filter(({ line }) => inSection(request.section, line))
    .sort((a, b) => a.line.day.localeCompare(b.line.day) || a.line.sourceKey.localeCompare(b.line.sourceKey));
  const page = chosen.slice(request.offset, request.offset + request.limit);
  const references = await readReferences(page);
  return {
    currency: outcomes[0]?.company.currency ?? "USD",
    totals: totalRows(opened.rows, opened.perLocation),
    locations: locationTotals(opened.rows),
    categories: SECTIONS.flatMap((section) =>
      lineCategories(
        counted.map(({ line }) => line),
        DIRECTIONS[section]
      ).map((category) => ({ ...category, section }))
    ),
    periods: periods({ ...opened, lines: counted }, request.every),
    lines: page.map((entry) => ({ ...detailLine(entry, request.section), references: references.get(entry) ?? [] })),
    lineCount: chosen.length,
  };
}
