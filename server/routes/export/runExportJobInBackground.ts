// Extracted from ./registerExportRecipientAndJobRoutes.ts
import { businessToday } from "../../lib/dateUtils";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { fetchAllCompanies } from "../../services/export-data";
import { sendExportEmail } from "../../services/emailService";
import type { RunningExportJob } from "../../services/exportJobs";
import { createTemporaryExportArchive, takeTemporaryExportArchive } from "../../helpers/temporaryExportArchive";
import { createScheduledExportArtifact } from "../../helpers/scheduledExportArtifact";
import { isEmailConfigError, retryAsync, type RetryResult } from "../../helpers/retryAsync";
import { createExportRun, finishExportRun, updateExportRun } from "../../helpers/exportRunTracker";
import type { startExportJob } from "./startExportJob";

type StartedExport = Extract<Awaited<ReturnType<typeof startExportJob>>, { done: false }>;

export function runExportJobInBackground({
  mode,
  job,
  fromDate,
  toDate,
  _t,
}: Pick<StartedExport, "mode" | "job" | "fromDate" | "toDate" | "_t">) {
  // Run async without blocking the response.
  void (async () => {
    const runType = mode === "email" ? "manual_email" : "manual_download";
    const runId = await createExportRun(runType);

    try {
      job.addStep("Fetching company list...", "info");
      const companies = await fetchAllCompanies();
      if (!companies || companies.length === 0) {
        await job.fail("No companies found");
        await finishExportRun(runId, { status: "failed", skippedReason: "No companies found." });
        return;
      }
      job.addStep(`Found ${companies.length} company/companies to export`, "success");

      const dateLabel = businessToday();

      if (mode === "download") {
        const { filePath, names, skipped, bytesWritten } = await createTemporaryExportArchive(
          job.id,
          companies,
          fromDate,
          toDate,
          (msg, level) => job.addStep(msg, level ?? "info")
        );

        if (names.length === 0) {
          const msg = "ZIP is empty — no companies exported successfully. Nothing will be downloaded.";
          await job.fail(msg);
          await finishExportRun(runId, { status: "failed", skippedReason: msg, companiesCount: companies.length });
          return;
        }

        if (skipped.length > 0) {
          job.addStep(`Skipped ${skipped.length} companies: ${skipped.join(", ")}`, "warning");
        }

        const sizeMB = (bytesWritten / 1024 / 1024).toFixed(1);
        job.addStep(`ZIP archive ready — ${sizeMB} MB, ${names.length} companies`, "success");

        await updateExportRun(runId, {
          companiesCount: companies.length,
          companyFilesCount: names.length,
          zipSizeBytes: bytesWritten,
          skippedCompanies: skipped.join(", ") || null,
        });

        job.addStep("Ready to download — starting download now", "success");
        await job.finish(await takeTemporaryExportArchive(filePath));
        logger.info("Export job completed", {
          module: "export",
          action: "start",
          status: "download_ready",
          durationMs: Date.now() - _t,
        });
        await finishExportRun(runId, { status: "success" });
        return;
      }

      const artifact = await createScheduledExportArtifact(
        `manual-email-${job.id}`,
        companies,
        fromDate,
        toDate,
        (message, level) => job.addStep(message, level ?? "info")
      );

      try {
        const { attachment, names, skipped, sizeBytes } = artifact;
        if (names.length === 0 || sizeBytes <= 0) {
          const message = "ZIP is empty — no companies exported successfully. Nothing will be sent.";
          await job.fail(message);
          await finishExportRun(runId, {
            status: "failed",
            skippedReason: message,
            companiesCount: companies.length,
          });
          return;
        }

        if (skipped.length > 0) {
          job.addStep(`Skipped ${skipped.length} companies: ${skipped.join(", ")}`, "warning");
        }

        const sizeMB = (sizeBytes / 1024 / 1024).toFixed(1);
        job.addStep(`ZIP archive ready — ${sizeMB} MB, ${names.length} companies`, "success");

        await updateExportRun(runId, {
          companiesCount: companies.length,
          companyFilesCount: names.length,
          zipSizeBytes: sizeBytes,
          skippedCompanies: skipped.join(", ") || null,
        });

        await updateExportRun(runId, { emailAttempted: true });
        job.addStep("Sending email (up to 3 attempts, 30 s between retries)...", "info");

        const emailRes = await retryAsync({
          label: "ManualEmail",
          attempts: 3,
          delayMs: 30 * 1000,
          fn: () => sendExportEmail(attachment, dateLabel, names),
          isSuccess: (result) => result.success,
          shouldRetry: (result) => !result.error || !isEmailConfigError(result.error),
          onAttempt: (attempt) => {
            if (attempt > 1) job.addStep(`Retry attempt ${attempt}/3...`, "info");
          },
        });
        await reportEmailOutcome(job, runId, emailRes, _t);
      } finally {
        await artifact.dispose();
      }
    } catch (err: unknown) {
      logger.error("Export job failed", {
        module: "export",
        action: "start",
        durationMs: Date.now() - _t,
        error: err,
      });
      await job.fail(getErrorMessage(err) || "Unexpected error");
      const buildFinishExportRunInput = () => ({
        status: "failed",
        skippedReason: getErrorMessage(err) || "Unexpected error",
      });
      await finishExportRun(runId, buildFinishExportRunInput()).catch(() => {
        // The job is already marked failed; a missing run-history row must not mask that.
      });
    }
  })();
}

/** Finishes the job and its run-history row from the email send outcome. */
async function reportEmailOutcome(
  job: RunningExportJob,
  runId: Awaited<ReturnType<typeof createExportRun>>,
  emailRes: RetryResult<Awaited<ReturnType<typeof sendExportEmail>>>,
  _t: number
): Promise<void> {
  if (emailRes.result.success) {
    job.addStep(`Email sent successfully to all recipients (attempt ${emailRes.attempts})`, "success");
    await job.finish();
    logger.info("Export job completed", {
      module: "export",
      action: "start",
      status: "success",
      durationMs: Date.now() - _t,
    });
    await finishExportRun(runId, {
      status: "success",
      emailSuccess: true,
      emailAttempts: emailRes.attempts,
    });
  } else {
    const errorMessage = emailRes.result.error || "Email send failed";
    await job.fail(errorMessage);
    logger.warn("Export job email failed", {
      module: "export",
      action: "start",
      status: "emailFailed",
      durationMs: Date.now() - _t,
    });
    await finishExportRun(runId, {
      status: "failed",
      emailSuccess: false,
      emailError: errorMessage,
      emailAttempts: emailRes.attempts,
    });
  }
}
