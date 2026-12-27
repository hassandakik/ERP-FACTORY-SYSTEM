import type { Offer } from "./productionBonusCreditedCategories";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { fail, rows, usd } from "./productionBonusCreditedCategories";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

// parseTargetBonusPaymentCommand and the handler keep their own checks and
// messages; this schema fixes the shape the Production Targets bonus panel sends.
const amountLike = z.union([z.number(), z.string()]);
export const checkoutPayInput = {
  query: emptyQuery,
  body: z.strictObject({
    confirm: z.boolean().optional(),
    currency: z.string().nullable().optional(),
    paymentDate: z.string().optional(),
    cashAccountId: z.number().optional(),
    method: z.string().optional(),
    rosterDate: z.string().nullable().optional(),
    selections: z
      .array(
        z.strictObject({
          date: z.string(),
          workerId: z.number(),
          expectedAmount: amountLike,
          token: z.string().optional(),
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

/** The worker's approved and still unpaid review of the day, locked until the payment commits. */
export async function lockApprovedReviewTx(tx: DbTransaction, workerId: number, companyId: number, date: string) {
  return rows(
    await tx.execute(sql`
                SELECT rv.id,rv.bonus_amount::text AS amount,
                  rv.extra_bales::text AS "extraBales",
                  rv.rate_per_bale::text AS rate,
                  details.breakdown AS breakdown
                FROM factory_target_bonus_reviews rv
                LEFT JOIN factory_target_bonus_checkout_details details
                  ON details.company_id=rv.company_id AND details.review_id=rv.id
                WHERE rv.company_id=${companyId} AND rv.production_date=${date}::date
                  AND rv.worker_id=${workerId} AND rv.status='approved'
                  AND NOT EXISTS (
                    SELECT 1 FROM factory_target_bonus_payments p
                    WHERE p.company_id=rv.company_id AND p.review_id=rv.id
                  )
                FOR UPDATE OF rv
              `)
  )[0];
}

export function prepareBonusComparison(original: Record<string, unknown> | undefined, quote: Offer) {
  if (!original) fail(409, "Previously approved bonus was paid or changed; refresh");
  const oldAmount = usd(String(original.amount));
  const oldLines = Array.isArray(original.breakdown) ? original.breakdown : null;
  const newLines = JSON.stringify(quote.lines);
  const oldLinesJson = oldLines === null ? null : JSON.stringify(oldLines);
  return { oldAmount, newLines, oldLinesJson };
}
