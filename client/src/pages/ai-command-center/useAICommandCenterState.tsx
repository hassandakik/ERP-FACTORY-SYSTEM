// Extracted from ./AICommandCenter.tsx to keep that module under the source-size cap.
import { formatTimeAgo } from "@/lib/format/namedDates";
import { apiGet } from "@/lib/api/request";
import { approveJobAction, createJob, TASKS, workOnJob } from "./agentJob";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Ban, CheckCheck, ListTodo, Loader2, ShieldCheck, XCircle } from "lucide-react";
import type { TaskStatus, AgentTask, AgentTaskDetail } from "./ApprovalCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { aiCommandCenterCatalog, aiCommandCenterText } from "@/i18n/catalog/ai-command-center";
import { doneToast, errorToast } from "@/lib/errorToast";
import { refreshLists } from "@/lib/refreshGroups";

export { ApprovalCard } from "./ApprovalCard";
export { StepRow } from "./StepRow";

// ── Helpers ───────────────────────────────────────────────────────────────────
export const STATUS_CONFIG: Record<
  TaskStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: React.ReactNode }
> = {
  planned: {
    get label() {
      return aiCommandCenterText("ai-command-center.planned");
    },
    variant: "secondary",
    icon: <ListTodo className="h-3 w-3" />,
  },
  running: {
    get label() {
      return aiCommandCenterText("ai-command-center.running");
    },
    variant: "default",
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
  },
  waiting_for_approval: {
    get label() {
      return aiCommandCenterText("ai-command-center.needsApproval");
    },
    variant: "default",
    icon: <ShieldCheck className="h-3 w-3" />,
  },
  completed: {
    get label() {
      return aiCommandCenterText("ai-command-center.completed");
    },
    variant: "secondary",
    icon: <CheckCheck className="h-3 w-3" />,
  },
  failed: {
    get label() {
      return aiCommandCenterText("ai-command-center.failed");
    },
    variant: "destructive",
    icon: <XCircle className="h-3 w-3" />,
  },
  cancelled: {
    get label() {
      return aiCommandCenterText("ai-command-center.cancelled");
    },
    variant: "outline",
    icon: <Ban className="h-3 w-3" />,
  },
};

export function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  return ms < 60_000 ? aiCommandCenterText("ai-command-center.justNow") : formatTimeAgo(ms / 1000);
}

/** The list and every opened task share the key's first part. */
const refreshTasks = () => refreshLists([[TASKS]]);

/** The ERP may still refuse what was approved, so the message depends on the answer. */
function approvalToast(outcome: Awaited<ReturnType<typeof approveJobAction>>) {
  return outcome.success
    ? doneToast(aiCommandCenterText("ai-command-center.approved"), aiCommandCenterText("ai-command-center.actionDone"))
    : errorToast(aiCommandCenterText("ai-command-center.actionNotDone"), outcome.message ?? undefined);
}

export function useAICommandCenterState() {
  const { t: mt } = useModuleTranslation(aiCommandCenterCatalog);
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [instruction, setInstruction] = useState("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<number | null>(null);
  const [tab, setTab] = useState("task");

  // ── Queries ─────────────────────────────────────────────────────────────
  const tasksQuery = useQuery<AgentTask[]>({ queryKey: [TASKS] });

  const runTask = useSaveAction({
    mutationFn: ({ taskId, message }: { taskId: number; message?: string }) => workOnJob(taskId, message, refreshTasks),
    onSaved: refreshTasks,
    errorTitle: mt("ai-command-center.runFailed"),
    onFailed: refreshTasks,
  });

  const taskDetailQuery = useQuery<AgentTaskDetail>({
    queryKey: [TASKS, activeTaskId],
    queryFn: () => apiGet(`${TASKS}/${activeTaskId}`),
    enabled: !!activeTaskId,
    refetchInterval: (q) => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return false;
      const s = (q.state.data as AgentTaskDetail | undefined)?.status;
      return runTask.isPending || s === "running" || s === "waiting_for_approval" ? 2_000 : false;
    },
  });

  const activeTask = taskDetailQuery.data;

  // Auto-switch tab to approvals when task is waiting
  useEffect(() => {
    if (activeTask?.status === "waiting_for_approval") setTab("approvals");
  }, [activeTask?.status]);

  // ── Mutations ────────────────────────────────────────────────────────────
  const createTask = useSaveAction({
    mutationFn: createJob,
    onSaved: (task) => {
      setActiveTaskId(task.id);
      setInstruction("");
      setUploadedFile(null);
      setTab("task");
      refreshTasks();
      runTask.mutate({ taskId: task.id });
    },
    errorTitle: mt("ai-command-center.failedToCreateTask"),
  });

  const cancelTask = useSaveAction({
    mutationFn: (taskId: number) => apiRequest("DELETE", `/api/ai-agent/tasks/${taskId}`),
    onSaved: refreshTasks,
    errorTitle: mt("ai-command-center.cancelFailed"),
  });

  const approveAction = useSaveAction({
    mutationFn: approveJobAction,
    onSaved: (outcome, { taskId }) => {
      setTab("task");
      refreshTasks();
      toast(approvalToast(outcome));
      if (outcome.taskStatus === "planned") runTask.mutate({ taskId });
    },
    errorTitle: mt("ai-command-center.approvalFailed"),
  });

  const rejectAction = useSaveAction({
    mutationFn: (approvalId: number) => apiRequest("POST", `/api/ai-agent/approvals/${approvalId}/reject`, {}),
    success: doneToast(mt("ai-command-center.rejected"), mt("ai-command-center.actionRejectedTaskCancelled")),
    onSaved: refreshTasks,
    errorTitle: mt("ai-command-center.rejectFailed"),
  });

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleSubmit = () => {
    const trimmed = instruction.trim();
    if (!trimmed) return;
    createTask.mutate({ instruction: trimmed, file: uploadedFile });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmit();
  };

  const plan = activeTask?.planJson;
  const steps = plan?.steps ?? [];
  const approvals = (activeTask?.approvals ?? []).filter((a) => a.status === "pending");
  const allTasks = tasksQuery.data ?? [];
  const statusCfg = activeTask ? STATUS_CONFIG[activeTask.status] : null;

  return {
    activeTask,
    activeTaskId,
    allTasks,
    approvals,
    approveAction,
    cancelTask,
    createTask,
    fileRef,
    handleKeyDown,
    handleSubmit,
    instruction,
    plan,
    rejectAction,
    runTask,
    setActiveTaskId,
    setInstruction,
    setTab,
    setUploadedFile,
    statusCfg,
    steps,
    tab,
    tasksQuery,
    uploadedFile,
  };
}
