// Extracted from ./statsCountryActivityRoutes.ts
import { pool } from "../../db";
import type { Request } from "express";

export async function handleGetStatsCountryActivityStep1(_req: Request) {
  let startDateStr: string;
  let endDateStr: string;
  let days: number;

  if (_req.query.startDate && _req.query.endDate) {
    startDateStr = _req.query.startDate as string;
    endDateStr = _req.query.endDate as string;
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);
    days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  } else {
    const rawDays = parseInt((_req.query.days as string) || "14");
    days = Math.min(Math.max(rawDays, 1), 90);
    const today = new Date();
    endDateStr = today.toISOString().substring(0, 10);
    const start = new Date(today);
    start.setDate(start.getDate() - (days - 1));
    startDateStr = start.toISOString().substring(0, 10);
  }

  // ── 1. Active ERP companies ──────────────────────────────────────────
  const companiesResult = await pool.query<{
    id: number;
    name: string;
    code: string;
  }>(`
        SELECT id, name, code
        FROM companies
        WHERE company_type = 'erp'
          AND active = true
        ORDER BY name ASC
      `);
  const companies = companiesResult.rows;
  return { startDateStr, endDateStr, days, companies };
}
