import type { AgentTask } from "./ApprovalCard";
import type { UseQueryResult } from "@tanstack/react-query";
import { EmptyState } from "@/components/ui/page-state";
import { History } from "lucide-react";
import { aiCommandCenterText } from "@/i18n/catalog/ai-command-center";

export function renderEmptyTasks(tasksQuery: UseQueryResult<AgentTask[], Error>, allTasks: AgentTask[]) {
  return (
    !tasksQuery.isLoading &&
    !(tasksQuery.isError && !tasksQuery.data) &&
    allTasks.length === 0 && (
      <EmptyState icon={History} title={aiCommandCenterText("ai-command-center.noTasksYet")} className="py-16" />
    )
  );
}
