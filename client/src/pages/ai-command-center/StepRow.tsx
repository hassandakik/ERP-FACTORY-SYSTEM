/** One line of what the AI worker did or said. */
import { useState } from "react";
import { Bot, CheckCircle2, ChevronRight, Clock, Eye, Loader2, ShieldCheck, User, XCircle } from "lucide-react";
import { activationProps } from "@/lib/keyboardActivation";
import type { PlanStep, StepStatus } from "./ApprovalCard";

const STEP_ICON: Record<StepStatus, React.ReactNode> = {
  pending: <Clock className="h-4 w-4 text-muted-foreground" />,
  running: <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />,
  completed: <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />,
  failed: <XCircle className="h-4 w-4 text-destructive-soft-foreground" />,
  waiting_approval: <ShieldCheck className="h-4 w-4 text-warning-soft-foreground" />,
  skipped: <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />,
};

/** What the worker answered, or what the user told it next. */
function TalkRow({ step }: { step: PlanStep }) {
  const Icon = step.tool === "userReply" ? User : Bot;
  return (
    <div className="flex items-start gap-3 py-2.5 px-3" data-testid={`step-row-${step.id}`}>
      <Icon className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
      <p className="text-sm whitespace-pre-wrap wrap-break-word min-w-0">{step.name}</p>
    </div>
  );
}

export function StepRow({ step }: { step: PlanStep }) {
  if (step.tool === "agentReply" || step.tool === "userReply") return <TalkRow step={step} />;
  return <WorkRow step={step} />;
}

function WorkRow({ step }: { step: PlanStep }) {
  const [open, setOpen] = useState(false);
  const hasResult = step.result != null || Boolean(step.error);

  return (
    <div className="group">
      <div
        className="flex items-start gap-3 py-2.5 px-3 rounded-md hover-elevate cursor-default"
        {...activationProps(() => hasResult && setOpen((o) => !o))}
        data-testid={`step-row-${step.id}`}
      >
        <div className="mt-0.5 shrink-0">{STEP_ICON[step.status]}</div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium leading-tight truncate">{step.name}</p>
          <p className="text-xs text-muted-foreground truncate">{step.tool}</p>
        </div>
        {step.status === "failed" && step.error && (
          <p className="text-xs text-destructive-soft-foreground max-w-[180px] truncate">{step.error}</p>
        )}
        {hasResult && (
          <Eye className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity shrink-0 mt-0.5" />
        )}
      </div>

      {open && hasResult && (
        <div className="mx-3 mb-2 rounded-md bg-muted/50 p-2.5 text-xs font-mono overflow-auto max-h-48">
          {step.error ? (
            <span className="text-destructive-soft-foreground">{step.error}</span>
          ) : (
            <pre className="whitespace-pre-wrap wrap-break-word">{JSON.stringify(step.result, null, 2)}</pre>
          )}
        </div>
      )}
    </div>
  );
}
