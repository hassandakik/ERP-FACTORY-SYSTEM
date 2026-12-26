import { codeLabel } from "@/components/CodeLabel";
import { StatusBadge } from "@/components/StatusBadge";
import { ErrorText } from "@/components/error-help/ErrorText";
import { renderEmptyTasks } from "./commandTaskEmptyState";

// Extracted from ./AICommandCenter.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { ErrorState } from "@/components/ui/page-state";
import { AlertTriangle, Ban, Bot, CheckCheck, History, Loader2, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { ApprovalCard, STATUS_CONFIG, StepRow, timeAgo, useAICommandCenterState } from "./useAICommandCenterState";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { aiCommandCenterCatalog } from "@/i18n/catalog/ai-command-center";

import { type Dispatch, type SetStateAction } from "react";

export function AICommandCenterSection({
  activeTask,
  activeTaskId,
  allTasks,
  approvals,
  approveAction,
  cancelTask,
  completedSteps,
  plan,
  progress,
  rejectAction,
  runTask,
  setActiveTaskId,
  setTab,
  statusCfg,
  steps,
  tab,
  tasksQuery,
}: Pick<
  ReturnType<typeof useAICommandCenterState>,
  | "activeTask"
  | "activeTaskId"
  | "allTasks"
  | "approvals"
  | "approveAction"
  | "cancelTask"
  | "completedSteps"
  | "plan"
  | "progress"
  | "rejectAction"
  | "runTask"
  | "setActiveTaskId"
  | "setTab"
  | "statusCfg"
  | "steps"
  | "tab"
  | "tasksQuery"
>) {
  const { t, tNode } = useModuleTranslation(aiCommandCenterCatalog);
  const renderTaskHeader = (task: NonNullable<typeof activeTask>) => (
    <CardHeader className="pb-3 flex flex-row items-start justify-between gap-3 flex-wrap">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <Badge variant="secondary" className="text-xs">
            {codeLabel(task.taskType)}
          </Badge>
          {statusCfg && (
            <Badge variant={statusCfg.variant} className="text-xs gap-1">
              {statusCfg.icon}
              {statusCfg.label}
            </Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground leading-snug line-clamp-2">{task.userInstruction}</p>
        {plan?.description && <p className="text-xs text-muted-foreground/70 mt-1 italic">{plan.description}</p>}
      </div>

      <div className="flex gap-2 shrink-0">
        {(task.status === "planned" || task.status === "running") && (
          <Button
            size="sm"
            onClick={() => runTask.mutate(task.id)}
            disabled={runTask.isPending}
            data-testid="button-run-task"
            className="gap-1.5"
          >
            {runTask.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {t("ai-command-center.run")}
          </Button>
        )}
        {!["completed", "failed", "cancelled"].includes(task.status) && (
          <Button
            aria-label={t("ai-command-center.cancel")}
            size="sm"
            variant="outline"
            onClick={voidAsync(async () => {
              if (await confirmDestructive(t("ai-command-center.confirm"))) cancelTask.mutate(task.id);
            })}
            disabled={cancelTask.isPending}
            data-testid="button-cancel-task"
          >
            <Ban className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </CardHeader>
  );
  return (
    <div className="lg:col-span-3 p-5 overflow-auto">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="task" data-testid="tab-task">
            {t("ai-command-center.activeTask")}
            {activeTask && (
              <StatusBadge status={activeTask.status} showIcon={false} className="ms-2 text-[11px] px-1.5" />
            )}
          </TabsTrigger>
          <TabsTrigger value="approvals" data-testid="tab-approvals">
            {t("ai-command-center.approvals")}
            {approvals.length > 0 && (
              <Badge variant="warning" className="ms-2 text-[11px] px-1.5">
                {approvals.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="history" data-testid="tab-history">
            <History className="h-3.5 w-3.5 me-1.5" />
            {t("ai-command-center.history")}
          </TabsTrigger>
        </TabsList>

        {/* ── Active Task tab ────────────────────────────────────────── */}
        <TabsContent value="task" className="space-y-4 mt-0">
          {!activeTask && <NoActiveTaskSection />}
          {activeTask && (
            <Card data-testid="card-active-task">
              {renderTaskHeader(activeTask)}

              {/* Progress bar */}
              {steps.length > 0 && (
                <div className="px-6 pb-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-muted-foreground">
                      {tNode("ai-command-center.steps", { completedSteps, count: steps.length })}
                    </span>
                    <span className="text-xs text-muted-foreground">{progress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Steps */}
              {steps.length > 0 && (
                <CardContent className="pt-2">
                  <div className="space-y-0.5">
                    {steps.map((step) => (
                      <StepRow key={step.id} step={step} />
                    ))}
                  </div>
                </CardContent>
              )}

              {/* Error */}
              {activeTask.errorMessage && (
                <CardContent className="pt-0">
                  <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3">
                    <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                    <ErrorText className="text-xs text-destructive">{activeTask.errorMessage}</ErrorText>
                  </div>
                </CardContent>
              )}
            </Card>
          )}

          {/* Completed — show result summary */}
          {activeTask?.status === "completed" && <CompletedTaskBanner setActiveTaskId={setActiveTaskId} />}
        </TabsContent>

        {/* ── Approvals tab ──────────────────────────────────────────── */}
        <TabsContent value="approvals" className="space-y-3 mt-0">
          {approvals.length === 0 && (
            <div className="text-center py-16 text-muted-foreground">
              <ShieldCheck className="h-10 w-10 mx-auto mb-3 opacity-25" />
              <p className="text-sm font-medium">{t("ai-command-center.noPendingApprovals")}</p>
              <p className="text-xs mt-1">{t("ai-command-center.whenAiPreparesDraft")}</p>
            </div>
          )}
          {approvals.map((approval) => (
            <ApprovalCard
              key={approval.id}
              approval={approval}
              onApprove={(id) => approveAction.mutate(id)}
              onReject={(id) => rejectAction.mutate(id)}
              approvePending={approveAction.isPending}
              rejectPending={rejectAction.isPending}
            />
          ))}
        </TabsContent>

        {/* ── History tab ────────────────────────────────────────────── */}
        <TabsContent value="history" className="mt-0">
          {tasksQuery.isLoading && (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
          {tasksQuery.isError && !tasksQuery.data && (
            <ErrorState
              onAction={() => void tasksQuery.refetch()}
              actionLabel={t("ai-command-center.tryAgain")}
              className="py-16"
            />
          )}
          {renderEmptyTasks(tasksQuery, allTasks)}
          {allTasks.length > 0 && (
            <div className="space-y-1.5">
              {allTasks.map((task) => {
                const cfg = STATUS_CONFIG[task.status];
                const isActive = task.id === activeTaskId;
                return (
                  <button
                    key={task.id}
                    className={`w-full text-start rounded-md px-3 py-2.5 hover-elevate transition-colors flex items-start gap-3 ${
                      isActive ? "bg-primary/5 ring-1 ring-primary/20" : ""
                    }`}
                    onClick={() => {
                      setActiveTaskId(task.id);
                      setTab("task");
                    }}
                    data-testid={`button-task-history-${task.id}`}
                  >
                    <div className="mt-0.5 shrink-0">{cfg.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium">{codeLabel(task.taskType)}</span>
                        <Badge variant={cfg.variant} className="text-[11px] px-1.5 gap-1">
                          {cfg.label}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{task.userInstruction}</p>
                    </div>
                    <span className="text-[11px] text-muted-foreground shrink-0">{timeAgo(task.createdAt)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Safety notice */}
      <Separator className="mt-6 mb-3" />
      <div className="flex items-start gap-2 text-muted-foreground/60">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5" />
        <p className="text-xs leading-relaxed">
          {tNode("ai-command-center.aiNeverPostsVouchers", {
            strong: <strong>{t("ai-command-center.approvals")}</strong>,
          })}
        </p>
      </div>
    </div>
  );
}

function CompletedTaskBanner({ setActiveTaskId }: { setActiveTaskId: Dispatch<SetStateAction<number | null>> }) {
  const { t } = useModuleTranslation(aiCommandCenterCatalog);
  return (
    <div className="flex items-center justify-between rounded-md bg-success-soft border border-success-soft-border px-4 py-3">
      <div className="flex items-center gap-2">
        <CheckCheck className="h-4 w-4 text-success-soft-foreground" />
        <span className="text-sm font-medium text-success-soft-foreground">{t("ai-command-center.taskCompleted")}</span>
      </div>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => setActiveTaskId(null)}
        data-testid="button-clear-task"
        className="text-xs gap-1 text-muted-foreground"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        {t("ai-command-center.newTask")}
      </Button>
    </div>
  );
}

function NoActiveTaskSection() {
  const { t } = useModuleTranslation(aiCommandCenterCatalog);
  return (
    <div className="text-center py-16 text-muted-foreground">
      <Bot className="h-10 w-10 mx-auto mb-3 opacity-25" />
      <p className="text-sm font-medium">{t("ai-command-center.noActiveTask")}</p>
      <p className="text-xs mt-1">{t("ai-command-center.writeInstructionLeft")}</p>
    </div>
  );
}
