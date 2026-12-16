import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { resolveEmployeeSalaryFields } from "./employeeSalaryCurrency";
// Extracted from ./employeeRoutes.ts
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { parseMoneyInput } from "../../lib/money";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

const employeeIdParams = z.strictObject({ id: stringParam });
const looseId = z.union([z.string(), z.number(), z.null()]).optional();
const looseAmount = z.union([z.string(), z.number(), z.null()]).optional();

const updateEmployeeInput = {
  params: employeeIdParams,
  query: emptyQuery,
  body: z.strictObject({
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    code: z.string().optional(),
    monthlySalary: z.union([z.string(), z.number()]).optional(),
    salaryCurrency: z.enum(["USD", "ZMW"]).optional(),
    salaryExchangeRate: z.string().optional(),
    department: z.string().nullable().optional(),
    active: z.boolean().optional(),
    joinDate: z.string().optional(),
    employeeGroupId: looseId,
    salesBonusPct: looseAmount,
    salesBonusPctSourceCompanyId: looseId,
    salesBonusPctLocationId: looseId,
    balesBonusRate: looseAmount,
  }),
} satisfies RequestSchemas;

const rateRowFields = {
  locationId: z.union([z.string(), z.number()]).nullable().optional(),
  sourceCompanyId: z.union([z.string(), z.number()]).nullable().optional(),
};
const baleRatesInput = {
  params: employeeIdParams,
  query: emptyQuery,
  body: z.strictObject({ rates: z.array(z.strictObject({ ...rateRowFields, rate: looseAmount })) }),
} satisfies RequestSchemas;
const balePctRatesInput = {
  params: employeeIdParams,
  query: emptyQuery,
  body: z.strictObject({ rates: z.array(z.strictObject({ ...rateRowFields, pct: looseAmount })) }),
} satisfies RequestSchemas;

const deleteEmployeeInput = {
  params: employeeIdParams,
  query: z.strictObject({
    forceDelete: z.string().optional(),
  }),
  body: emptyBody,
} satisfies RequestSchemas;

type EmployeeUpdateBody = z.infer<typeof updateEmployeeInput.body>;
type LooseId = string | number | null | undefined;

function parseEmployeeGroupId(employeeGroupId: LooseId) {
  return employeeGroupId === null || employeeGroupId === "" || employeeGroupId === "none"
    ? null
    : parseInt(employeeGroupId as string);
}

/** A blank or null id clears the field; anything else is parsed as an integer. */
function blankIdToNull(value: LooseId) {
  return value === "" || value === null ? null : parseInt(value as string);
}

/** A blank or null amount clears the field; anything else is stored as sent. */
function blankAmountToNull(value: LooseId) {
  return value === "" || value === null ? null : value;
}

/** The plain profile fields of the body that were sent. */
function employeeProfileUpdates(body: EmployeeUpdateBody) {
  const { firstName, lastName, code, monthlySalary, department, active, joinDate } = body;
  const updates: Record<string, unknown> = {};
  if (firstName !== undefined) updates.firstName = firstName;
  if (lastName !== undefined) updates.lastName = lastName;
  if (code !== undefined) updates.code = code;
  if (monthlySalary !== undefined) updates.monthlySalary = monthlySalary;
  if (department !== undefined) updates.department = department;
  if (active !== undefined) updates.active = active;
  if (joinDate !== undefined) updates.joinDate = joinDate;
  return updates;
}

/** Profile fields, then the group and bonus fields that were sent (blank clears them). */
function employeeUpdateFields(body: EmployeeUpdateBody) {
  const { employeeGroupId, salesBonusPct, salesBonusPctSourceCompanyId, salesBonusPctLocationId, balesBonusRate } =
    body;
  const updates = employeeProfileUpdates(body);
  if (employeeGroupId !== undefined) updates.employeeGroupId = parseEmployeeGroupId(employeeGroupId);
  if (salesBonusPct !== undefined) updates.salesBonusPct = blankAmountToNull(salesBonusPct);
  if (salesBonusPctSourceCompanyId !== undefined)
    updates.salesBonusPctSourceCompanyId = blankIdToNull(salesBonusPctSourceCompanyId);
  if (salesBonusPctLocationId !== undefined) updates.salesBonusPctLocationId = blankIdToNull(salesBonusPctLocationId);
  if (balesBonusRate !== undefined) updates.balesBonusRate = blankAmountToNull(balesBonusRate);
  return updates;
}

/**
 * A failed balance check answers 409 Conflict with the balance details; other
 * refusals (salary advances, transaction history) answer 400.
 */
function employeeDeleteFailure(result: { message?: string; employeeBalance?: unknown; ledgerBalance?: unknown }) {
  if (result.employeeBalance !== undefined || result.ledgerBalance !== undefined) {
    return {
      status: 409,
      body: {
        message: result.message,
        employeeBalance: result.employeeBalance,
        ledgerBalance: result.ledgerBalance,
        requiresConfirmation: true,
      },
    };
  }
  return { status: 400, body: { message: result.message } };
}

/** Per-location bale rate and bale percentage routes of one employee. */
function registerEmployeeBaleRateRoutes(app: Express) {
  app.put("/api/employees/:id/bale-rates", requireAuth, validateRequest(baleRatesInput), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const employeeId = parseInt(req.params.id);
      const { rates } = req.body;
      if (!Array.isArray(rates)) return res.status(400).json({ message: "rates must be an array" });
      const valid = rates.flatMap((r) => {
        const rate = parseMoneyInput(r.rate);
        if (!r.locationId || !rate?.gt(0)) return [];
        return [
          {
            locationId: parseInt(r.locationId),
            rate: rate.toFixed(),
            sourceCompanyId: r.sourceCompanyId ? parseInt(r.sourceCompanyId) : null,
          },
        ];
      });
      await storage.setEmployeeBaleRates(employeeId, companyId, valid);
      return res.json({ ok: true });
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  app.get("/api/employees/:id/bale-pct-rates", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const employeeId = parseInt(req.params.id);
      const rates = await storage.getEmployeeBalePctRates(employeeId, companyId);
      return res.json(rates);
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  app.put("/api/employees/:id/bale-pct-rates", requireAuth, validateRequest(balePctRatesInput), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const employeeId = parseInt(req.params.id);
      const { rates } = req.body;
      if (!Array.isArray(rates)) return res.status(400).json({ message: "rates must be an array" });
      const valid = rates.flatMap((r) => {
        const pct = parseMoneyInput(r.pct);
        if (!r.locationId || !pct?.gt(0)) return [];
        return [
          {
            locationId: parseInt(r.locationId),
            pct: pct.toFixed(),
            sourceCompanyId: r.sourceCompanyId ? parseInt(r.sourceCompanyId) : null,
          },
        ];
      });
      await storage.setEmployeeBalePctRates(employeeId, companyId, valid);
      return res.json({ ok: true });
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });
}

export function registerEmployeeUpdateRoutes(app: Express) {
  registerEmployeeBaleRateRoutes(app);

  app.patch("/api/employees/:id", requireAuth, validateRequest(updateEmployeeInput), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid employee ID" });

      const updates = employeeUpdateFields(req.body);
      Object.assign(updates, await resolveEmployeeSalaryFields(companyId, req.body));

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ message: "No fields to update" });
      }

      const updated = await storage.updateEmployee(id, companyId, updates);
      if (!updated) return res.status(404).json({ message: "Employee not found" });

      res.json(updated);
    } catch (error: unknown) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.delete("/api/employees/:id", requireAuth, validateRequest(deleteEmployeeInput), async (req, res) => {
    try {
      // Only Admin can delete employees
      const userRole = req.session.currentRole;
      if (!hasRolePermission(userRole, "system.admin")) {
        return res.status(403).json({
          message: "Only Admin users can delete employees",
        });
      }

      const employeeId = parseInt(req.params.id);
      if (isNaN(employeeId)) {
        return res.status(400).json({ message: "Invalid employee ID" });
      }

      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      // Get employee to verify it exists and belongs to current company
      const allEmployees = await storage.getAllEmployees(req.session.currentCompanyId);
      const employee = allEmployees.find((e) => e.id === employeeId);

      if (!employee) {
        return res.status(404).json({ message: "Employee not found" });
      }

      if (employee.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({
          message: "Access denied: Employee belongs to a different company",
        });
      }

      // Check for forceDelete flag from query parameter
      const forceDelete = req.query.forceDelete === "true";

      const result = await storage.deleteEmployee(employeeId, forceDelete);

      if (!result.success) {
        const failure = employeeDeleteFailure(result);
        return res.status(failure.status).json(failure.body);
      }

      res.json({ message: "Employee deleted successfully" });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
