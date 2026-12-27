/** Giving the AI worker a job, and keeping it working until it stops. */
import { AI_AGENT_PATHS } from "@/lib/api/aiAgentPaths";
import { apiSend } from "@/lib/api/request";
import { uploadFactoryForm } from "@/lib/factory/uploadFactoryForm";
import { aiCommandCenterText } from "@/i18n/catalog/ai-command-center";
import type { POImportDraft } from "@/components/chat-widget/chatWidgetTypes";
import type { AgentTask, TaskStatus } from "./ApprovalCard";

export const TASKS = AI_AGENT_PATHS.tasks;

/** Reads an attached purchase order; the server keeps its lines with the job. */
async function readPurchaseOrder(file: File) {
  const form = new FormData();
  form.append("file", file);
  const data: POImportDraft = await uploadFactoryForm(
    AI_AGENT_PATHS.parsePurchaseOrder,
    form,
    aiCommandCenterText("ai-command-center.fileNotRead")
  );
  return {
    fileName: file.name,
    poNumber: data.poNumber,
    containerNumber: data.containerNumber,
    importDate: data.importDate,
    currency: data.currency,
    supplierId: data.supplierId,
    supplierRaw: data.supplierRaw,
    lines: data.lines.map(({ rawName, rawCode, itemName, stockItemId, qty, rate }) => ({
      rawName,
      rawCode,
      itemName,
      stockItemId,
      qty,
      rate,
    })),
    charges: data.charges,
  };
}

export async function createJob({ instruction, file }: { instruction: string; file: File | null }) {
  const attachment = file ? { attachment: await readPurchaseOrder(file) } : {};
  return apiSend<AgentTask>("POST", TASKS, { instruction, ...attachment });
}

/** Each request does a few steps and answers "planned" while there is more to do. */
export async function workOnJob(taskId: number, message: string | undefined, onProgress: () => void) {
  let body: { message?: string } = message ? { message } : {};
  let status: TaskStatus;
  do {
    ({ status } = await apiSend<{ status: TaskStatus }>("POST", `${TASKS}/${taskId}/run`, body));
    body = {};
    onProgress();
  } while (status === "planned");
  return status;
}

/** Saves what the worker prepared; `success` is false when the ERP refused it. */
export const approveJobAction = ({ id }: { id: number; taskId: number }) =>
  apiSend<{ success: boolean; message: string | null; taskStatus: TaskStatus }>(
    "POST",
    `${AI_AGENT_PATHS.approvals}/${id}/approve`,
    {}
  );
