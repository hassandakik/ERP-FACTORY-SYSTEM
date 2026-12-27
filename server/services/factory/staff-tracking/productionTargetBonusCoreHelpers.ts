import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import type { ProductionTargetBonusRate } from "@shared/factoryProductionTargetBonusCore";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseDate(value: unknown): string | null {
  if (typeof value !== "string" || !DATE_RE.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return utc.toISOString().slice(0, 10) === value ? value : null;
}

export function todayBeirut() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Beirut",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

type RawRule = {
  id: number | string;
  scope: "company" | "worker";
  workerId: number | string | null;
  effectiveFrom: string;
  enabled: boolean;
  ratePerExtraBale: string;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
};

type RateWithHistory = ProductionTargetBonusRate & Pick<RawRule, "note" | "createdBy" | "createdAt">;

export async function readRates(companyId: number): Promise<RateWithHistory[]> {
  const found = await db.execute(sql`
    SELECT id, scope, worker_id AS "workerId", effective_from::text AS "effectiveFrom",
           enabled, rate_per_extra_bale::text AS "ratePerExtraBale", note,
           created_by AS "createdBy", created_at::text AS "createdAt"
    FROM factory_production_target_bonus_rates WHERE company_id = ${companyId}
    ORDER BY effective_from DESC, id DESC
  `);
  return (resultRows(found) as RawRule[]).map((row) => ({
    ...row,
    id: Number(row.id),
    workerId: row.workerId == null ? null : Number(row.workerId),
  }));
}
