// Extracted from ./bonuses.ts
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { storage } from "../../storage";
import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { autoCalculateBonusesInput } from "./payrollWriteSchemas";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import {
  createSalesQuery,
  loadPctLocationSales,
  loadEmployeeRates,
  calculateEmployeeBonus,
} from "../../services/erp-payroll/payrollBonusCalculationData";

export function registerPayrollBonusCalculationRoutes(app: Express) {
  // Payroll - Auto-calculate bonuses server-side (single call instead of N×M client fetches)
  app.post(
    "/api/payroll/auto-calculate-bonuses",
    requireAuth,
    requireNonPOS,
    validateRequest(autoCalculateBonusesInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { startDate, endDate, pctLocationId, pctSourceCompanyId } = req.body;
        if (!startDate || !endDate) return res.status(400).json({ message: "startDate and endDate are required" });

        // Fetch all active employees
        const allEmployees = await storage.getAllEmployees(companyId);
        const activeEmployees = allEmployees.filter((e: Record<string, unknown>) => e.status !== "inactive");

        const querySales = createSalesQuery(startDate, endDate);
        // Prefetch pct location if provided
        const pctSales = await loadPctLocationSales({
          companyId,
          userKey: String(req.session.userId ?? req.user?.id ?? ""),
          pctLocationId,
          pctSourceCompanyId,
          querySales,
        });

        const results: Array<{ employeeId: number; amount: string; breakdown: string[] }> = [];
        const { allBaleRates, allBalePctRates } = await loadEmployeeRates(
          companyId,
          activeEmployees.map((emp) => emp.id)
        );

        for (const emp of activeEmployees) {
          const { total, lines } = await calculateEmployeeBonus({
            emp,
            companyId,
            baleRates: allBaleRates.filter((entry) => entry.employeeId === emp.id),
            balePctRates: allBalePctRates.filter((entry) => entry.employeeId === emp.id),
            querySales,
            pctSales,
          });
          if (total.gt(0)) {
            results.push({ employeeId: emp.id, amount: total.toFixed(2), breakdown: lines });
          }
        }

        return res.json({ results });
      } catch (error: unknown) {
        logger.error("[/api/payroll/auto-calculate-bonuses]", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
