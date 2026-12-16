import { finishExportRun } from "../../helpers/exportRunTracker";

export async function finishExportRunWithError({
  runId,
  finalStatus,
  emailSuccess,
  emailError,
  emailAttempts,
  waSuccess,
  waError,
  waAttempts,
}: {
  runId: number;
  finalStatus: "success" | "partial_failed" | "failed";
  emailSuccess: boolean;
  emailError: string | undefined;
  emailAttempts: number;
  waSuccess: boolean;
  waError: string | undefined;
  waAttempts: number;
}) {
  await finishExportRun(runId, {
    status: finalStatus,
    emailSuccess,
    emailError: emailError ?? null,
    emailAttempts,
    whatsappSuccess: waSuccess,
    whatsappError: waError ?? null,
    whatsappAttempts: waAttempts,
  });
}
