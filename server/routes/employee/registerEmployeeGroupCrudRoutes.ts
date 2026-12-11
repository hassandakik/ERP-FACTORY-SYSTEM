// Extracted from ./employeeGroupRoutes.ts
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { storage } from "../../storage";
import { requireAuth, requireNonPOS } from "../../auth";
import { insertEmployeeGroupSchema } from "@shared/schema";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

// The handlers parse ids with parseInt and re-check the create body with
// insertEmployeeGroupSchema, so these schemas only fix the shape.
const groupIdParams = z.strictObject({ id: stringParam });

export const groupBodyFields = {
  name: z.string().optional(),
  description: z.string().optional(),
  active: z.boolean().optional(),
};

const createEmployeeGroupInput = {
  query: emptyQuery,
  body: z.strictObject({
    ...groupBodyFields,
    groupType: z.enum(["Employee", "Worker"]).optional(),
    companyId: z.unknown().optional(), // sent by client/src/pages/payroll/usePayrollGroupMutations.tsx; not used (session company wins)
  }),
} satisfies RequestSchemas;

const updateEmployeeGroupInput = {
  params: groupIdParams,
  query: emptyQuery,
  body: z.strictObject({
    name: z.string().optional(),
    description: z.string().nullable().optional(),
    groupType: z.enum(["Employee", "Worker"]).optional(),
    active: z.boolean().optional(),
    companyId: z.number().optional(), // ignored: a group stays in the session company
  }),
} satisfies RequestSchemas;

export const deleteGroupInput = { params: groupIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

const employeeMemberInput = {
  params: z.strictObject({ groupId: stringParam, employeeId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerEmployeeGroupCrudRoutes(app: Express) {
  // Employee Groups
  app.get("/api/employee-groups", requireAuth, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }
      const groups = await storage.getAllEmployeeGroups(req.session.currentCompanyId);
      res.json(groups);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/employee-groups/:id", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return res.status(400).json({ message: "No company selected" });
      }
      const groupId = parseInt(req.params.id);
      if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
      const group = await storage.getEmployeeGroupById(groupId, companyId);
      if (!group) return res.status(404).json({ message: "Employee group not found" });
      res.json(group);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/employee-groups",
    requireAuth,
    requireNonPOS,
    validateRequest(createEmployeeGroupInput),
    async (req, res) => {
      try {
        if (!req.session.currentCompanyId) {
          return res.status(400).json({ message: "No company selected" });
        }
        const parsed = insertEmployeeGroupSchema.parse({
          ...req.body,
          companyId: req.session.currentCompanyId,
        });
        const group = await storage.createEmployeeGroup(parsed);
        res.status(201).json(group);
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.patch(
    "/api/employee-groups/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updateEmployeeGroupInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const groupId = parseInt(req.params.id);
        if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
        const { name, description, active, groupType } = req.body;
        const group = await storage.updateEmployeeGroup(groupId, companyId, { name, description, active, groupType });
        if (!group) return res.status(404).json({ message: "Employee group not found" });
        res.json(group);
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/employee-groups/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(deleteGroupInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const groupId = parseInt(req.params.id);
        if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
        const deleted = await storage.deleteEmployeeGroup(groupId, companyId);
        if (!deleted) return res.status(404).json({ message: "Employee group not found" });
        res.status(204).send();
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get("/api/employee-groups/:id/members", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const groupId = parseInt(req.params.id);
      if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
      const group = await storage.getEmployeeGroupById(groupId, companyId);
      if (!group) {
        return res.status(404).json({ message: "Employee group not found" });
      }
      const members = await storage.getEmployeeGroupMembers(groupId, companyId);
      res.json(members);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/employee-groups/:groupId/members/:employeeId",
    requireAuth,
    requireNonPOS,
    validateRequest(employeeMemberInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const groupId = parseInt(req.params.groupId);
        if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
        const employeeId = parseInt(req.params.employeeId);
        if (isNaN(employeeId)) return res.status(400).json({ message: "Invalid employee ID" });
        const result = await storage.addEmployeeToGroup(groupId, employeeId, companyId);
        if (result === "group-not-found") return res.status(404).json({ message: "Employee group not found" });
        if (result === "member-not-found") return res.status(404).json({ message: "Employee not found" });
        if (result === "worker-required")
          return res.status(400).json({ message: "Only Worker records can be added to worker groups" });
        res.status(201).send();
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/employee-groups/:groupId/members/:employeeId",
    requireAuth,
    requireNonPOS,
    validateRequest(employeeMemberInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const groupId = parseInt(req.params.groupId);
        if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
        const employeeId = parseInt(req.params.employeeId);
        if (isNaN(employeeId)) return res.status(400).json({ message: "Invalid employee ID" });
        if (!(await storage.removeEmployeeFromGroup(groupId, employeeId, companyId))) {
          return res.status(404).json({ message: "Employee group not found" });
        }
        res.status(204).send();
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Worker Groups
  app.get("/api/worker-groups", requireAuth, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }
      const allGroups = await storage.getAllEmployeeGroups(req.session.currentCompanyId);
      const workerGroups = allGroups.filter((group) => group.groupType === "Worker");
      res.json(workerGroups);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
