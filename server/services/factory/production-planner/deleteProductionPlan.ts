import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";

interface DeleteProductionPlanInput {
  companyId: number;
  date: string;
}

export async function deleteProductionPlan({ companyId, date }: DeleteProductionPlanInput) {
  const planResult = await db.execute(sql`
        SELECT id FROM factory_production_plans
        WHERE company_id = ${companyId} AND plan_date = ${date}
      `);
  const planRows = Array.isArray(planResult) ? planResult : resultRows(planResult);
  if (planRows[0]) {
    const planId = Number(planRows[0].id);
    await db.execute(sql`DELETE FROM factory_production_plan_entries WHERE plan_id = ${planId}`);
    await db.execute(sql`DELETE FROM factory_production_plans WHERE id = ${planId}`);
  }
  return { message: "Plan deleted" };
}
