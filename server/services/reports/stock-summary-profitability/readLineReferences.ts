import { and, inArray, sql } from "drizzle-orm";
import { vouchers } from "@shared/schema";
import type { StockReportReference } from "@shared/stockSummaryProfitability";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import type { DetailLine } from "./reportDetail";

/** The number behind a source key such as `offload:81`, or null for a line of another source. */
function sourceId({ line }: DetailLine, source: RegExp): number | null {
  const found = source.exec(line.sourceKey);
  return found ? Number(found[1]) : null;
}

const OFFLOAD = /^offload:(\d+)$/;
const EVIDENCE = /^(?:evidence:.*|legacy-linked-receipt):(\d+)$/;
const idList = (ids: readonly number[]) =>
  sql`(SELECT value::bigint FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`;

type Labelled = { lineId: number; id: number; label: string };

async function containersOf(companyIds: readonly number[], lineIds: readonly number[]): Promise<Labelled[]> {
  if (!lineIds.length) return [];
  return resultRows<Labelled>(
    await db.execute(sql`
      SELECT i.id AS "lineId", c.id, c.container_number AS label
        FROM container_offload_items i
        JOIN container_offloads o ON o.id = i.offload_id
        JOIN containers c ON c.id = o.container_id
       WHERE i.id IN ${idList(lineIds)} AND c.company_id IN ${companyIds}
    `)
  );
}

async function movementsOf(companyIds: readonly number[], lineIds: readonly number[]): Promise<Labelled[]> {
  if (!lineIds.length) return [];
  return resultRows<Labelled>(
    await db.execute(sql`
      SELECT e.id::int AS "lineId", e.id::int AS id, COALESCE(e.source_number, e.source_id, '') AS label
        FROM inventory_value_movements e
       WHERE e.id IN ${idList(lineIds)} AND e.company_id IN ${companyIds}
    `)
  );
}

const byLine = (rows: readonly Labelled[]) => new Map(rows.map((row) => [Number(row.lineId), row]));
const present = (ids: readonly (number | null)[]) => [...new Set(ids.filter((id) => id !== null))];

/** The documents of the lines' own companies that each line can be traced to: its voucher, its container, or the entry that moved the stock. */
export async function readLineReferences(
  lines: readonly DetailLine[]
): Promise<ReadonlyMap<DetailLine, StockReportReference[]>> {
  const companyIds = [...new Set(lines.map((line) => line.companyId))];
  const voucherIds = present(lines.map(({ line }) => line.voucherId));
  const numbers = voucherIds.length
    ? await db
        .select({ id: vouchers.id, label: vouchers.voucherNumber })
        .from(vouchers)
        .where(and(inArray(vouchers.companyId, companyIds), inArray(vouchers.id, voucherIds)))
    : [];
  const voucherLabels = new Map(numbers.map((voucher) => [voucher.id, voucher.label]));
  const containers = byLine(await containersOf(companyIds, present(lines.map((entry) => sourceId(entry, OFFLOAD)))));
  const movements = byLine(await movementsOf(companyIds, present(lines.map((entry) => sourceId(entry, EVIDENCE)))));
  return new Map(
    lines.map((entry): [DetailLine, StockReportReference[]] => {
      const { voucherId, document } = entry.line;
      const voucher = voucherId === null ? undefined : voucherLabels.get(voucherId);
      const container = containers.get(sourceId(entry, OFFLOAD) ?? -1);
      const movement = movements.get(sourceId(entry, EVIDENCE) ?? -1);
      return [
        entry,
        [
          ...(document ? [document] : []),
          ...(voucherId !== null && voucher ? [{ kind: "voucher" as const, id: voucherId, label: voucher }] : []),
          ...(container ? [{ kind: "container" as const, id: container.id, label: container.label }] : []),
          ...(movement?.label ? [{ kind: "movement" as const, id: movement.id, label: movement.label }] : []),
        ],
      ];
    })
  );
}
