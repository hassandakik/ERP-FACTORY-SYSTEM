// Extracted from ./reportBuilderRoutes.ts
import { type Express } from "express";
import { requireAuth } from "../../auth";
import { validateRequest, emptyQuery } from "../../lib/validateRequest";
import { z } from "zod";
import { reportAction } from "./reportBuilderRouteSupport";
import {
  listReportSchedules,
  createReportSchedule,
  updateReportSchedule,
  setReportScheduleEnabled,
} from "../../services/reportBuilder/scheduleService";
import {
  listReportRecipients,
  createReportRecipient,
  setReportRecipientEnabled,
  listScheduleRecipientIds,
  setReportScheduleRecipients,
} from "../../services/reportBuilder/recipientService";
import { queueManualReportDelivery } from "../../services/reportBuilder/delivery-queue/deliveryQueue";
import { listReportDeliveries, retryFailedReportDelivery } from "../../services/reportBuilder/delivery-attempts/deliveryAttempts";
import {
  listSchedulesSchema,
  createScheduleSchema,
  updateScheduleSchema,
  setScheduleEnabledSchema,
} from "@shared/reportBuilder/scheduleCommands";
import {
  listRecipientsSchema,
  createRecipientSchema,
  setRecipientEnabledSchema,
  setScheduleRecipientsSchema,
  queueManualDeliverySchema,
  listDeliveriesSchema,
  retryDeliverySchema,
} from "@shared/reportBuilder/deliveryCommands";

const scheduleIdsSchema = z.strictObject({ templateId: z.string().uuid(), scheduleId: z.string().uuid() });
export const command = <T extends z.ZodType>(schema: T) => ({
  query: emptyQuery,
  body: z.strictObject({ input: schema }),
});

export function registerReportScheduleAndRecipientRoutes(app: Express) {
  app.post(
    "/api/report-builder/schedules/list",
    requireAuth,
    validateRequest(command(listSchedulesSchema)),
    reportAction(listSchedulesSchema, listReportSchedules)
  );
  app.post(
    "/api/report-builder/schedules/create",
    requireAuth,
    validateRequest(command(createScheduleSchema)),
    reportAction(createScheduleSchema, createReportSchedule)
  );
  app.post(
    "/api/report-builder/schedules/update",
    requireAuth,
    validateRequest(command(updateScheduleSchema)),
    reportAction(updateScheduleSchema, updateReportSchedule)
  );
  app.post(
    "/api/report-builder/schedules/enabled",
    requireAuth,
    validateRequest(command(setScheduleEnabledSchema)),
    reportAction(setScheduleEnabledSchema, setReportScheduleEnabled)
  );
  app.post(
    "/api/report-builder/recipients/list",
    requireAuth,
    validateRequest(command(listRecipientsSchema)),
    reportAction(listRecipientsSchema, listReportRecipients)
  );
  app.post(
    "/api/report-builder/recipients/create",
    requireAuth,
    validateRequest(command(createRecipientSchema)),
    reportAction(createRecipientSchema, createReportRecipient)
  );
}

export function registerReportDeliveryRoutes(app: Express) {
  app.post(
    "/api/report-builder/recipients/enabled",
    requireAuth,
    validateRequest(command(setRecipientEnabledSchema)),
    reportAction(setRecipientEnabledSchema, setReportRecipientEnabled)
  );
  app.post(
    "/api/report-builder/recipients/schedule-list",
    requireAuth,
    validateRequest(command(scheduleIdsSchema)),
    reportAction(scheduleIdsSchema, listScheduleRecipientIds)
  );
  app.post(
    "/api/report-builder/recipients/schedule-save",
    requireAuth,
    validateRequest(command(setScheduleRecipientsSchema)),
    reportAction(setScheduleRecipientsSchema, setReportScheduleRecipients)
  );
  app.post(
    "/api/report-builder/deliveries/queue",
    requireAuth,
    validateRequest(command(queueManualDeliverySchema)),
    reportAction(queueManualDeliverySchema, queueManualReportDelivery)
  );
  app.post(
    "/api/report-builder/deliveries/list",
    requireAuth,
    validateRequest(command(listDeliveriesSchema)),
    reportAction(listDeliveriesSchema, listReportDeliveries)
  );
  app.post(
    "/api/report-builder/deliveries/retry",
    requireAuth,
    validateRequest(command(retryDeliverySchema)),
    reportAction(retryDeliverySchema, retryFailedReportDelivery)
  );
}
