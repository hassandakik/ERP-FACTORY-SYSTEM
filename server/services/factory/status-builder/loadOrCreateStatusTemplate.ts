import { db } from "../../../db";
import { statusReportTemplates, statusMetrics } from "@shared/schema";
import { eq } from "drizzle-orm";

export async function loadOrCreateStatusTemplate(companyId: number) {
  let [template] = await db
    .select()
    .from(statusReportTemplates)
    .where(eq(statusReportTemplates.companyId, companyId))
    .limit(1);

  if (!template) {
    const [created] = await db
      .insert(statusReportTemplates)
      .values({ companyId, name: "Default Template" })
      .returning();
    template = created;

    // Seed with the three sample metrics specified in the requirements
    await db.insert(statusMetrics).values([
      {
        templateId: created.id,
        name: "Production",
        beforeSourceType: "manual",
        sourceType: "production",
        sourceField: "quantity",
        operation: "sum",
        filtersJson: {},
        sortOrder: 0,
      },
      {
        templateId: created.id,
        name: "Stock In",
        beforeSourceType: "manual",
        sourceType: "stock_in",
        sourceField: "quantity",
        operation: "sum",
        filtersJson: {},
        sortOrder: 1,
      },
      {
        templateId: created.id,
        name: "In / Out Gate",
        beforeSourceType: "manual",
        sourceType: "gate",
        sourceField: "quantity",
        operation: "in_minus_out",
        filtersJson: {},
        sortOrder: 2,
      },
    ]);
  }
  return template;
}
