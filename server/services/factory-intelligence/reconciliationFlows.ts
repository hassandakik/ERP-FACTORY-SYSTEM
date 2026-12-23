/** The dated movements and the separately stored balances that the reconciliation compares. */
import type Decimal from "decimal.js";
import { and, desc, eq, sql } from "drizzle-orm";
import { factoryIntelligenceObservations } from "@shared/schema";
import { addDays } from "@shared/factoryIntelligence/calendar";
import { db } from "../../db";
import { firstRow, resultRows } from "../../lib/queryResult";
import { productionBaleDateSql } from "../factory/productionBaleScope";
import { dec, ZERO } from "./decimal";
import type { ReportContext } from "./reportContext";
import { exitCte, stockCte } from "./stockSql";

export interface RawFlow {
  openingKg: Decimal;
  receivedKg: Decimal;
  returnsKg: Decimal;
  introducedKg: Decimal;
  otherOutKg: Decimal;
  /** What the raw stock records themselves say is left now; null for a past date. */
  storedKg: Decimal | null;
}

type RawRow = { kind: string; before: string; inside: string };

/**
 * Receipts, adjustments and mix sources by date. A legacy container without receipt rows keeps only its
 * current received weight, which its DEDUCT adjustments have already lowered, so they are not repeated.
 */
export async function loadRawFlow(context: ReportContext): Promise<RawFlow> {
  const { companyId, from, to, today } = context;
  const rows = resultRows<RawRow>(
    await db.execute(sql`
      WITH legacy AS (
        SELECT rs.id, c.supplier_id, rs.received_kg AS kg, rs.offloaded_at::date AS day FROM factory_raw_stock rs
          LEFT JOIN factory_containers c ON c.id = rs.container_id AND c.company_id = ${companyId}
         WHERE rs.company_id = ${companyId} AND rs.deleted_at IS NULL AND NOT EXISTS (
           SELECT 1 FROM factory_container_receipts r WHERE r.company_id = ${companyId} AND r.container_id = rs.container_id AND r.deleted_at IS NULL)
      ), events AS (
        SELECT 'received' AS kind, receipt_date AS day, received_kg AS kg FROM factory_container_receipts
         WHERE company_id = ${companyId} AND deleted_at IS NULL
        UNION ALL SELECT 'received', day, kg FROM legacy
        UNION ALL
        SELECT CASE WHEN UPPER(a.type) = 'ADD' THEN 'returns' ELSE 'other' END, LEFT(a.date, 10)::date, a.kg
          FROM factory_raw_material_adjustments a
         WHERE a.company_id = ${companyId} AND a.deleted_at IS NULL
           AND (UPPER(a.type) = 'ADD' OR a.supplier_id IS NULL OR a.supplier_id NOT IN (SELECT supplier_id FROM legacy WHERE supplier_id IS NOT NULL))
        UNION ALL
        SELECT 'introduced', COALESCE(mb.batch_date, mb.created_at::date), ms.weight_kg FROM factory_mix_batch_sources ms
          JOIN factory_mix_batches mb ON mb.id = ms.mix_batch_id AND mb.company_id = ${companyId} AND mb.deleted_at IS NULL
         WHERE ms.source_batch_id IS NULL AND UPPER(COALESCE(ms.source_type, '')) <> 'BATCH'
      )
      SELECT kind, COALESCE(SUM(kg) FILTER (WHERE day < ${from}::date), 0) AS before,
             COALESCE(SUM(kg) FILTER (WHERE day BETWEEN ${from}::date AND ${to}::date), 0) AS inside
        FROM events GROUP BY kind`)
  );
  const of = (kind: string, column: "before" | "inside") => dec(rows.find((row) => row.kind === kind)?.[column] ?? 0);
  return {
    openingKg: of("received", "before")
      .plus(of("returns", "before"))
      .minus(of("other", "before"))
      .minus(of("introduced", "before")),
    receivedKg: of("received", "inside"),
    returnsKg: of("returns", "inside"),
    introducedKg: of("introduced", "inside"),
    otherOutKg: of("other", "inside"),
    storedKg: to >= today ? await storedRawKg(companyId) : null,
  };
}

/** Container counters (received less used), plus added material, less mixes that name no container. */
async function storedRawKg(companyId: number): Promise<Decimal> {
  const row = firstRow<{ kg: string }>(
    await db.execute(sql`
      SELECT (SELECT COALESCE(SUM(received_kg - used_kg), 0) FROM factory_raw_stock WHERE company_id = ${companyId} AND deleted_at IS NULL)
           + (SELECT COALESCE(SUM(kg), 0) FROM factory_raw_material_adjustments
               WHERE company_id = ${companyId} AND deleted_at IS NULL AND UPPER(type) = 'ADD')
           - (SELECT COALESCE(SUM(ms.weight_kg), 0) FROM factory_mix_batch_sources ms
                JOIN factory_mix_batches mb ON mb.id = ms.mix_batch_id AND mb.company_id = ${companyId} AND mb.deleted_at IS NULL
               WHERE ms.source_batch_id IS NULL AND UPPER(COALESCE(ms.source_type, '')) <> 'BATCH'
                 AND NOT EXISTS (SELECT 1 FROM factory_raw_stock rs WHERE rs.company_id = ${companyId}
                                  AND rs.container_id = ms.container_id AND rs.deleted_at IS NULL)) AS kg`)
  );
  return dec(row?.kg);
}

export interface Quantity {
  bales: number;
  kg: Decimal;
}
export interface FinishedFlow {
  opening: Quantity;
  produced: Quantity;
  sold: Quantity;
  waste: Quantity;
  other: Quantity;
  /** Bales whose stored status says they are in stock; null for a past date. */
  stored: Quantity | null;
}

const quantity = (row: { bales: string; kg: string | null } | undefined): Quantity => ({
  bales: Number(row?.bales ?? 0),
  kg: dec(row?.kg ?? 0),
});
export const NONE: Quantity = { bales: 0, kg: ZERO };

export async function loadFinishedFlow(context: ReportContext): Promise<FinishedFlow> {
  const { companyId, from, to, today, timezone } = context;
  const day = sql.raw(productionBaleDateSql("b"));
  const rows = resultRows<{ kind: string; bales: string; kg: string | null }>(
    await db.execute(sql`
      WITH ${exitCte(companyId, timezone)},
      life AS (
        SELECT b.weight_kg AS kg, ${day} AS made,
               -- A sale dated before its production still leaves stock only once the bale exists.
               CASE WHEN e.day IS NOT NULL THEN GREATEST(e.day, ${day}) END AS gone, e.kind FROM factory_bales b LEFT JOIN last_exit e ON e.bale_id = b.id
         WHERE b.company_id = ${companyId} AND b.status <> 'PENDING_PRESSING'
      )
      SELECT 'opening' AS kind, COUNT(*) AS bales, SUM(kg) AS kg FROM life WHERE made < ${from}::date AND (gone IS NULL OR gone >= ${from}::date)
      UNION ALL SELECT 'produced', COUNT(*), SUM(kg) FROM life WHERE made BETWEEN ${from}::date AND ${to}::date
      UNION ALL SELECT kind, COUNT(*), SUM(kg) FROM life
                 WHERE gone BETWEEN ${from}::date AND ${to}::date AND made <= ${to}::date GROUP BY kind`)
  );
  const of = (kind: string) => quantity(rows.find((row) => row.kind === kind));
  const removed = of("removed");
  const repacked = of("repacked");
  let stored: Quantity | null = null;
  if (to >= today)
    stored = quantity(
      firstRow<{ bales: string; kg: string | null }>(
        await db.execute(sql`WITH ${stockCte(context)} SELECT COUNT(*) AS bales, SUM(kg) AS kg FROM stock`)
      )
    );
  return {
    opening: of("opening"),
    produced: of("produced"),
    sold: of("sale"),
    waste: of("waste"),
    other: { bales: removed.bales + repacked.bales, kg: removed.kg.plus(repacked.kg) },
    stored,
  };
}

export interface BaleCostCheck {
  kg: Decimal;
  recorded: Decimal;
  atBatchCost: Decimal;
  uncosted: number;
}

/** Recorded bale cost against the current cost per KG of the batch each bale came from. */
export async function loadBaleCostCheck(context: ReportContext): Promise<BaleCostCheck> {
  const row = firstRow<{ kg: string; recorded: string; batch: string; uncosted: string }>(
    await db.execute(sql`
      WITH ${stockCte(context)}
      SELECT COALESCE(SUM(s.kg), 0) AS kg, COALESCE(SUM(s.cost), 0) AS recorded, COALESCE(SUM(s.kg * mb.cost_per_kg), 0) AS batch,
             COUNT(*) FILTER (WHERE s.cost IS NULL OR mb.cost_per_kg IS NULL) AS uncosted
        FROM stock s JOIN factory_bales b ON b.id = s.id LEFT JOIN factory_mix_batches mb ON mb.id = b.mix_batch_id AND mb.company_id = ${context.companyId}
       WHERE s.cost IS NOT NULL AND mb.cost_per_kg IS NOT NULL OR s.cost IS NULL`)
  );
  return {
    kg: dec(row?.kg),
    recorded: dec(row?.recorded),
    atBatchCost: dec(row?.batch),
    uncosted: Number(row?.uncosted ?? 0),
  };
}

export type Observation = typeof factoryIntelligenceObservations.$inferSelect;

export async function loadObservations(companyId: number): Promise<Observation[]> {
  return db
    .select()
    .from(factoryIntelligenceObservations)
    .where(and(eq(factoryIntelligenceObservations.companyId, companyId)))
    .orderBy(desc(factoryIntelligenceObservations.observedOn), desc(factoryIntelligenceObservations.id))
    .limit(500);
}

/** The latest count made on the report's last day. A count of another day proves nothing about this one. */
export function observationOn(rows: readonly Observation[], subject: string, day: string): Observation | null {
  return rows.find((row) => row.subject === subject && row.observedOn === day) ?? null;
}

export const dayBefore = (day: string) => addDays(day, -1);
