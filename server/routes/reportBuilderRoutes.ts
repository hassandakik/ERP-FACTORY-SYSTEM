import express, { type Express } from "express";
import { requireAuth } from "../auth";
import { validateRequest, emptyQuery } from "../lib/validateRequest";
import { z } from "zod";
import {
  reportAction,
  searchWithCursor,
  reportUploadGate,
  uploadQuerySchema,
  uploadBodySchema,
  searchSchema,
} from "./reportBuilderRouteSupport";
import { listReportSourceDescriptors } from "../services/reportBuilder/sourceEngine";
import { listAccountPickerCompanies } from "../services/reportBuilder/accountPicker";
import {
  listReportTemplates,
  listReportTemplateVersions,
  readReportTemplateVersion,
} from "../services/reportBuilder/templateQueries";
import {
  createReportTemplate,
  saveReportTemplateDraft,
  publishReportTemplate,
  duplicateReportTemplate,
  restoreReportTemplateVersion,
  changeReportTemplateMetadata,
  archiveReportTemplate,
} from "../services/reportBuilder/templateLifecycle";
import { importReportTemplateDraft } from "../services/reportBuilder/importTemplateDraft";
import {
  listReportAccountGroups,
  readReportAccountGroup,
  createReportAccountGroup,
  updateReportAccountGroup,
  archiveReportAccountGroup,
} from "../services/reportBuilder/accountGroupService";
import { appendReportManualInput } from "../services/reportBuilder/manualInputService";
import { generateReport } from "../services/reportBuilder/reportGeneration";
import { readReportPreviewPage, downloadGeneratedReport } from "../services/reportBuilder/reportRunRead";
import { listReportHistory, readReportHistory } from "../services/reportBuilder/reportHistory";
import {
  listReportSchedules,
  createReportSchedule,
  updateReportSchedule,
  setReportScheduleEnabled,
} from "../services/reportBuilder/scheduleService";
import {
  listReportRecipients,
  createReportRecipient,
  setReportRecipientEnabled,
  listScheduleRecipientIds,
  setReportScheduleRecipients,
} from "../services/reportBuilder/recipientService";
import { queueManualReportDelivery } from "../services/reportBuilder/deliveryQueue";
import { listReportDeliveries, retryFailedReportDelivery } from "../services/reportBuilder/deliveryAttempts";
import { reportApiStore } from "../services/reportBuilder/reportApiStorage";
import { compareOriginalReport } from "../services/reportBuilder/baselineComparison";
import { baselineEnvelopeSchema, decodeBaselineEnvelope } from "./reportBaselineEnvelope";
import { BASELINE_METADATA_BYTES } from "@shared/reportBuilder/baselineCommands";
import {
  templateListSchema,
  createTemplateSchema,
  saveTemplateDraftSchema,
  publishTemplateSchema,
  copyTemplateSchema,
  restoreTemplateVersionSchema,
  changeTemplateMetadataSchema,
  archiveTemplateSchema,
  versionListSchema,
  readTemplateVersionSchema,
} from "@shared/reportBuilder/templateCommands";
import {
  accountGroupListSchema,
  accountGroupReadSchema,
  createAccountGroupSchema,
  updateAccountGroupSchema,
  archiveAccountGroupSchema,
} from "@shared/reportBuilder/accountGroups";
import { appendManualInputSchema } from "@shared/reportBuilder/manualInputs";
import {
  generateReportSchema,
  reportPreviewPageSchema,
  reportRunReadSchema,
} from "@shared/reportBuilder/generationCommands";
import { listReportHistorySchema, reportHistoryDetailSchema } from "@shared/reportBuilder/archiveCommands";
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
const empty = z.strictObject({});
const scheduleIdsSchema = z.strictObject({ templateId: z.string().uuid(), scheduleId: z.string().uuid() });
const command = <T extends z.ZodType>(schema: T) => ({ query: emptyQuery, body: z.strictObject({ input: schema }) });
// Exact manifest-declared paths, no dynamic operation dispatch. Nested input
// keeps explicit source company choices separate from the active owner company.
function registerReportTemplateRoutes(app: Express) {
  app.post(
    "/api/report-builder/catalog",
    requireAuth,
    validateRequest(command(empty)),
    reportAction(empty, async (_input, grant) => ({
      companies: await listAccountPickerCompanies(grant),
      sources: listReportSourceDescriptors(),
      validatedOutputEnabled: process.env.REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED === "true",
    }))
  );
  app.post(
    "/api/report-builder/templates/list",
    requireAuth,
    validateRequest(command(templateListSchema)),
    reportAction(templateListSchema, listReportTemplates)
  );
  app.post(
    "/api/report-builder/templates/create",
    requireAuth,
    validateRequest(command(createTemplateSchema)),
    reportAction(createTemplateSchema, createReportTemplate)
  );
  app.post(
    "/api/report-builder/templates/save",
    requireAuth,
    validateRequest(command(saveTemplateDraftSchema)),
    reportAction(saveTemplateDraftSchema, saveReportTemplateDraft)
  );
  app.post(
    "/api/report-builder/templates/publish",
    requireAuth,
    validateRequest(command(publishTemplateSchema)),
    reportAction(publishTemplateSchema, publishReportTemplate)
  );
  app.post(
    "/api/report-builder/templates/duplicate",
    requireAuth,
    validateRequest(command(copyTemplateSchema)),
    reportAction(copyTemplateSchema, duplicateReportTemplate)
  );
  app.post(
    "/api/report-builder/templates/restore",
    requireAuth,
    validateRequest(command(restoreTemplateVersionSchema)),
    reportAction(restoreTemplateVersionSchema, restoreReportTemplateVersion)
  );
  app.post(
    "/api/report-builder/templates/metadata",
    requireAuth,
    validateRequest(command(changeTemplateMetadataSchema)),
    reportAction(changeTemplateMetadataSchema, changeReportTemplateMetadata)
  );
  app.post(
    "/api/report-builder/templates/archive",
    requireAuth,
    validateRequest(command(archiveTemplateSchema)),
    reportAction(archiveTemplateSchema, archiveReportTemplate)
  );
  app.post(
    "/api/report-builder/templates/versions",
    requireAuth,
    validateRequest(command(versionListSchema)),
    reportAction(versionListSchema, listReportTemplateVersions)
  );
  app.post(
    "/api/report-builder/templates/read",
    requireAuth,
    validateRequest(command(readTemplateVersionSchema)),
    reportAction(readTemplateVersionSchema, readReportTemplateVersion)
  );
}

function registerReportImportAndGroupRoutes(app: Express) {
  app.post(
    "/api/report-builder/templates/import",
    requireAuth,
    reportUploadGate,
    express.raw({ type: "application/octet-stream", limit: 10 * 1024 * 1024, inflate: false }),
    validateRequest({ query: uploadQuerySchema, body: uploadBodySchema }),
    reportAction(
      z.strictObject({ metadata: uploadQuerySchema, bytes: uploadBodySchema }),
      async (input, grant) => importReportTemplateDraft(input.metadata, input.bytes, grant, await reportApiStore()),
      (req) => ({ metadata: req.query, bytes: req.body })
    )
  );
  app.post(
    "/api/report-builder/accounts/search",
    requireAuth,
    validateRequest(command(searchSchema)),
    reportAction(searchSchema, searchWithCursor)
  );
  app.post(
    "/api/report-builder/groups/list",
    requireAuth,
    validateRequest(command(accountGroupListSchema)),
    reportAction(accountGroupListSchema, listReportAccountGroups)
  );
  app.post(
    "/api/report-builder/groups/read",
    requireAuth,
    validateRequest(command(accountGroupReadSchema)),
    reportAction(accountGroupReadSchema, readReportAccountGroup)
  );
  app.post(
    "/api/report-builder/groups/create",
    requireAuth,
    validateRequest(command(createAccountGroupSchema)),
    reportAction(createAccountGroupSchema, createReportAccountGroup)
  );
}

function registerReportDataAndRunRoutes(app: Express) {
  app.post(
    "/api/report-builder/groups/update",
    requireAuth,
    validateRequest(command(updateAccountGroupSchema)),
    reportAction(updateAccountGroupSchema, updateReportAccountGroup)
  );
  app.post(
    "/api/report-builder/groups/archive",
    requireAuth,
    validateRequest(command(archiveAccountGroupSchema)),
    reportAction(archiveAccountGroupSchema, archiveReportAccountGroup)
  );
  app.post(
    "/api/report-builder/inputs/append",
    requireAuth,
    validateRequest(command(appendManualInputSchema)),
    reportAction(appendManualInputSchema, appendReportManualInput)
  );
  app.post(
    "/api/report-builder/runs/generate",
    requireAuth,
    validateRequest(command(generateReportSchema)),
    reportAction(generateReportSchema, async (input, grant) => generateReport(input, grant, await reportApiStore()))
  );
  app.post(
    "/api/report-builder/runs/preview",
    requireAuth,
    validateRequest(command(reportPreviewPageSchema)),
    reportAction(reportPreviewPageSchema, async (input, grant) =>
      readReportPreviewPage(input, grant, await reportApiStore())
    )
  );
}

function registerReportArtifactRoutes(app: Express) {
  app.post(
    "/api/report-builder/runs/download",
    requireAuth,
    validateRequest(command(reportRunReadSchema)),
    reportAction(reportRunReadSchema, async (input, grant, res) => {
      const file = await downloadGeneratedReport(input, grant, await reportApiStore());
      res.set({
        "Content-Type": file.contentType,
        "Content-Disposition": 'attachment; filename="' + file.filename + '"',
        "X-Report-Sha256": file.sha256,
        "Cache-Control": file.cacheControl,
      });
      res.send(file.bytes);
    })
  );
  app.post(
    "/api/report-builder/runs/compare-original",
    requireAuth,
    reportUploadGate,
    express.raw({
      type: "application/octet-stream",
      limit: 10 * 1024 * 1024 + BASELINE_METADATA_BYTES + 4,
      inflate: false,
    }),
    validateRequest({ query: emptyQuery, body: baselineEnvelopeSchema }),
    reportAction(
      baselineEnvelopeSchema,
      async (body, grant) => {
        const { command, bytes } = decodeBaselineEnvelope(body);
        return compareOriginalReport(command, bytes, grant, await reportApiStore());
      },
      (req) => req.body
    )
  );
  app.post(
    "/api/report-builder/history/list",
    requireAuth,
    validateRequest(command(listReportHistorySchema)),
    reportAction(listReportHistorySchema, listReportHistory)
  );
  app.post(
    "/api/report-builder/history/detail",
    requireAuth,
    validateRequest(command(reportHistoryDetailSchema)),
    reportAction(reportHistoryDetailSchema, readReportHistory)
  );
}

function registerReportScheduleAndRecipientRoutes(app: Express) {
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

function registerReportDeliveryRoutes(app: Express) {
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
export function registerReportBuilderRoutes(app: Express) {
  registerReportTemplateRoutes(app);
  registerReportImportAndGroupRoutes(app);
  registerReportDataAndRunRoutes(app);
  registerReportArtifactRoutes(app);
  registerReportScheduleAndRecipientRoutes(app);
  registerReportDeliveryRoutes(app);
}
