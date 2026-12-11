// Extracted from ./registerTransporterStatementWhatsappRoutes.ts
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { parseId } from "../../lib/parseId";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

// Shapes only; the handlers parse the ids and value ranges themselves.
export const accountParams = z.strictObject({ accountId: stringParam });

const saveSettingsInput = {
  params: accountParams,
  query: emptyQuery,
  body: z.strictObject({ paymentTermsDays: z.number() }),
} satisfies RequestSchemas;

const saveEntryDueDateInput = {
  params: z.strictObject({ entryId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ dueDate: z.string().nullable() }),
} satisfies RequestSchemas;

export function registerTransporterSettingsRoutes(app: Express) {
  // GET /api/transporter-statement/transporters
  // Returns only Loans accounts whose name matches a transporter currently
  // used in an active OTW container for this company (case-insensitive).
  app.get("/api/transporter-statement/transporters", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const result = await db.execute(sql`
        SELECT DISTINCT
          la.id,
          la.name,
          la.code,
          la.account_type  AS "accountType",
          la.opening_balance       AS "openingBalance",
          la.opening_balance_side  AS "openingBalanceSide"
        FROM ledger_accounts la
        WHERE la.company_id = ${companyId}
          AND la.account_type = 'Loans'
          AND la.deleted_at IS NULL
          AND EXISTS (
            SELECT 1
            FROM containers c
            WHERE c.company_id = ${companyId}
              AND LOWER(TRIM(c.transporter)) = LOWER(TRIM(la.name))
              AND c.status NOT IN ('OFFLOADED','CLOSED','COMPLETED')
          )
        ORDER BY la.name
      `);

      res.json(result.rows);
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  // GET /api/transporter-statement/:accountId/settings
  app.get("/api/transporter-statement/:accountId/settings", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const accountId = parseId(req.params.accountId);
      if (accountId === null) return res.status(400).json({ message: "Invalid account ID" });

      const rows = await db.execute(
        sql`SELECT payment_terms_days FROM transporter_payment_settings
            WHERE company_id = ${companyId} AND ledger_account_id = ${accountId} LIMIT 1`
      );
      const row = rows.rows?.[0] as { payment_terms_days: number } | undefined;
      res.json({ paymentTermsDays: row?.payment_terms_days ?? 0 });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  // PUT /api/transporter-statement/:accountId/settings
  app.put(
    "/api/transporter-statement/:accountId/settings",
    requireAuth,
    requireNonPOS,
    validateRequest(saveSettingsInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const accountId = parseId(req.params.accountId);
        if (accountId === null) return res.status(400).json({ message: "Invalid account ID" });

        const { paymentTermsDays } = z
          .object({
            paymentTermsDays: z.number().int().min(0).max(365),
          })
          .parse(req.body);

        await db.execute(
          sql`INSERT INTO transporter_payment_settings (company_id, ledger_account_id, payment_terms_days)
            VALUES (${companyId}, ${accountId}, ${paymentTermsDays})
            ON CONFLICT (company_id, ledger_account_id)
            DO UPDATE SET payment_terms_days = EXCLUDED.payment_terms_days, updated_at = now()`
        );

        res.json({ paymentTermsDays });
      } catch (err: unknown) {
        res.status(400).json({ message: getErrorMessage(err) });
      }
    }
  );

  // PUT /api/transporter-entry-due-dates/:entryId
  app.put(
    "/api/transporter-entry-due-dates/:entryId",
    requireAuth,
    requireNonPOS,
    validateRequest(saveEntryDueDateInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const entryId = parseId(req.params.entryId);
        if (entryId === null) return res.status(400).json({ message: "Invalid entry ID" });

        const { dueDate } = z
          .object({
            dueDate: z.string().nullable(),
          })
          .parse(req.body);

        // The voucher line must belong to the caller's company, and a due date
        // stored by another company is never overwritten or deleted.
        const owned = await db.execute(
          sql`SELECT 1 FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id
             WHERE e.id = ${entryId} AND v.company_id = ${companyId}`
        );
        if (owned.rows.length === 0) return res.status(404).json({ message: "Entry not found" });

        if (dueDate) {
          const written = await db.execute(
            sql`INSERT INTO transporter_entry_due_dates (voucher_entry_id, company_id, due_date)
              VALUES (${entryId}, ${companyId}, ${dueDate})
              ON CONFLICT (voucher_entry_id)
              DO UPDATE SET due_date = EXCLUDED.due_date, updated_at = now()
              WHERE transporter_entry_due_dates.company_id = EXCLUDED.company_id
              RETURNING voucher_entry_id`
          );
          if (written.rows.length === 0) return res.status(404).json({ message: "Entry not found" });
        } else {
          await db.execute(
            sql`DELETE FROM transporter_entry_due_dates WHERE voucher_entry_id = ${entryId} AND company_id = ${companyId}`
          );
        }

        res.json({ ok: true, dueDate });
      } catch (err: unknown) {
        res.status(400).json({ message: getErrorMessage(err) });
      }
    }
  );
}
