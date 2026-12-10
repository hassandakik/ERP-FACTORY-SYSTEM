/**
 * Employee-group and worker-group management routes.
 *
 * CRUD and membership for employee groups and worker groups. Extracted from
 * employeeRoutes.ts as a sub-registrar; behaviour is unchanged.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireNonPOS } from "../../auth";
import { employees, insertEmployeeGroupSchema } from "@shared/schema";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { registerEmployeeGroupCrudRoutes, groupBodyFields, deleteGroupInput } from "./registerEmployeeGroupCrudRoutes";

const createWorkerGroupInput = {
  query: emptyQuery,
  body: z.strictObject({ ...groupBodyFields, groupType: z.unknown().optional() }),
} satisfies RequestSchemas;

const workerMemberInput = {
  params: z.strictObject({ groupId: stringParam, workerId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerEmployeeGroupRoutes(app: Express) {
  registerEmployeeGroupCrudRoutes(app);

  app.get("/api/worker-groups/with-members", requireAuth, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }
      const companyId = req.session.currentCompanyId;
      const allGroups = await storage.getAllEmployeeGroups(companyId);
      const workerGroups = allGroups.filter((group) => group.groupType === "Worker");

      // Worker groups are a strict Worker-only boundary. Old bad memberships
      // may still exist in employee_group_members, so resolve each membership
      // through employees and omit anything that is not employeeType=Worker.
      const groupsWithMembers = await Promise.all(
        workerGroups.map(async (group) => {
          const memberRecords = await storage.getEmployeeGroupMembers(group.id, companyId);
          const members = await Promise.all(
            memberRecords.map(async (member) => {
              if (member.employeeId === null) return undefined;
              const [worker] = await db
                .select()
                .from(employees)
                .where(and(eq(employees.id, member.employeeId), eq(employees.companyId, companyId)));
              return worker?.employeeType === "Worker" ? worker : undefined;
            })
          );
          return {
            ...group,
            members: members.filter((member): member is NonNullable<typeof member> => Boolean(member)),
          };
        })
      );
      res.json(groupsWithMembers);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/worker-groups",
    requireAuth,
    requireNonPOS,
    validateRequest(createWorkerGroupInput),
    async (req, res) => {
      try {
        if (!req.session.currentCompanyId) {
          return res.status(400).json({ message: "No company selected" });
        }
        const parsed = insertEmployeeGroupSchema.parse({
          ...req.body,
          companyId: req.session.currentCompanyId,
          groupType: "Worker",
        });
        const group = await storage.createEmployeeGroup(parsed);
        res.status(201).json(group);
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/worker-groups/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(deleteGroupInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const deleted = await storage.deleteEmployeeGroup(parseInt(req.params.id), companyId);
        if (!deleted) return res.status(404).json({ message: "Worker group not found" });
        res.status(204).send();
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get("/api/worker-groups/:id/members", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const groupId = parseInt(req.params.id);
      if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
      const group = await storage.getEmployeeGroupById(groupId);
      if (!group || group.companyId !== companyId || group.groupType !== "Worker") {
        return res.status(404).json({ message: "Worker group not found" });
      }

      const memberRecords = await storage.getEmployeeGroupMembers(groupId, companyId);
      const members = await Promise.all(
        memberRecords.map(async (member) => {
          if (member.employeeId === null) return undefined;
          const [worker] = await db
            .select()
            .from(employees)
            .where(and(eq(employees.id, member.employeeId), eq(employees.companyId, companyId)));
          return worker?.employeeType === "Worker" ? member : undefined;
        })
      );
      res.json(members.filter((member): member is NonNullable<typeof member> => Boolean(member)));
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/worker-groups/:groupId/members/:workerId",
    requireAuth,
    requireNonPOS,
    validateRequest(workerMemberInput),
    async (req, res) => {
      try {
        if (!req.session.currentCompanyId) {
          return res.status(400).json({ message: "No company selected" });
        }
        const companyId = req.session.currentCompanyId;
        const groupId = parseInt(req.params.groupId);
        const workerId = parseInt(req.params.workerId);
        if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
        if (isNaN(workerId)) return res.status(400).json({ message: "Invalid worker ID" });

        const group = await storage.getEmployeeGroupById(groupId);
        if (!group || group.companyId !== companyId || group.groupType !== "Worker") {
          return res.status(403).json({ message: "Worker group not found or access denied" });
        }

        const [worker] = await db
          .select()
          .from(employees)
          .where(and(eq(employees.id, workerId), eq(employees.companyId, companyId)));
        if (!worker) {
          return res.status(404).json({ message: "Worker not found" });
        }
        if (worker.employeeType !== "Worker") {
          return res.status(400).json({ message: "Only Worker records can be added to worker groups" });
        }

        await storage.addEmployeeToGroup(groupId, workerId);
        res.status(201).send();
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/worker-groups/:groupId/members/:workerId",
    requireAuth,
    requireNonPOS,
    validateRequest(workerMemberInput),
    async (req, res) => {
      try {
        if (!req.session.currentCompanyId) {
          return res.status(400).json({ message: "No company selected" });
        }
        const companyId = req.session.currentCompanyId;
        const groupId = parseInt(req.params.groupId);
        const workerId = parseInt(req.params.workerId);
        if (isNaN(groupId)) return res.status(400).json({ message: "Invalid group ID" });
        if (isNaN(workerId)) return res.status(400).json({ message: "Invalid worker ID" });

        const group = await storage.getEmployeeGroupById(groupId);
        if (!group || group.companyId !== companyId || group.groupType !== "Worker") {
          return res.status(403).json({ message: "Worker group not found or access denied" });
        }

        await storage.removeEmployeeFromGroup(groupId, workerId);
        res.status(204).send();
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
