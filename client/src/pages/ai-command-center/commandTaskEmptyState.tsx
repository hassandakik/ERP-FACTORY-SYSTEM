import type { AgentTask } from "./ApprovalCard";
import type { UseQueryResult } from "@tanstack/react-query";
import { EmptyState } from "@/components/ui/page-state";
import { History } from "lucide-react";

export function renderEmptyTasks(tasksQuery: UseQueryResult<AgentTask[], Error>, allTasks: AgentTask[]) {
  return (
    !tasksQuery.isLoading &&
    !(tasksQuery.isError && !tasksQuery.data) &&
    allTasks.length === 0 && <EmptyState icon={History} title="No tasks yet" className="py-16" />
  );
}
