// Extracted from ./useAgentCardState.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { AgentDutySummary } from "./types";
import type { PrepaidDesignation } from "./AgentCardTypes";
import type { useAgentCardUiState } from "./useAgentCardUiState";

export function useAgentCardPrepaid(
  {
    saveOrder,
    toast,
    setReplaceTarget,
    setReplaceAmountWarning,
  }: Pick<
    ReturnType<typeof useAgentCardUiState>,
    "saveOrder" | "toast" | "setReplaceTarget" | "setReplaceAmountWarning"
  >,
  companyId: {
    agent: AgentDutySummary;
    companyId: number;
    waGroupChatId?: string;
  }["companyId"],
  agent: {
    agent: AgentDutySummary;
    companyId: number;
    waGroupChatId?: string;
  }["agent"]
) {
  const resetOrder = () => saveOrder(null);

  // ── Prepaid designations ──────────────────────────────────────────────────
  const prepaidQKey = [`/api/git/agent-prepaid/${companyId}/${encodeURIComponent(agent.agentName)}`];
  const { data: prepaidData } = useQuery<{ designations: PrepaidDesignation[] }>({
    queryKey: prepaidQKey,
    staleTime: 120_000,
  });
  const dbPrepaidIds = useMemo(() => (prepaidData?.designations ?? []).map((d) => d.containerId), [prepaidData]);
  const isDbOverride = dbPrepaidIds.length > 0;

  const setAllPrepaidMutation = useMutation({
    mutationFn: (containerIds: number[]) =>
      apiRequest("POST", `/api/git/agent-prepaid/${companyId}/${encodeURIComponent(agent.agentName)}/set-all`, {
        containerIds,
      }),
    onMutate: async (containerIds) => {
      // The whole list is replaced, so it must be known first or the saved containers would be lost.
      if (!prepaidData) throw new Error("The prepaid containers have not loaded yet. Please try again.");
      await queryClient.cancelQueries({ queryKey: prepaidQKey });
      const previous = queryClient.getQueryData(prepaidQKey);
      queryClient.setQueryData(prepaidQKey, { designations: containerIds.map((id) => ({ containerId: id })) });
      return { previous };
    },
    onSuccess: (_data, containerIds, context) => {
      void queryClient.invalidateQueries({ queryKey: prepaidQKey });
      const prev =
        (context?.previous as { designations: { containerId: number }[] } | undefined)?.designations?.length ?? 0;
      if (containerIds.length > prev)
        toast({
          title: "Container designated as prepaid",
          description: "It now appears at the top of the list with a Prepaid badge.",
        });
    },
    onError: (e: ClientErrorLike, _vars, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData(prepaidQKey, context.previous);
      toast({ title: "Failed to update prepaid", description: e.message, variant: "destructive" });
    },
  });

  const replacePrepaidMutation = useMutation({
    mutationFn: (body: { oldContainerId: number; newContainerId: number; confirmDifferentAmount?: boolean }) =>
      apiRequest("POST", `/api/git/agent-prepaid/${companyId}/${encodeURIComponent(agent.agentName)}/replace`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: prepaidQKey });
      setReplaceTarget(null);
      setReplaceAmountWarning(null);
    },
    onError: (e: ClientErrorLike) => toast({ title: "Replace failed", description: e.message, variant: "destructive" }),
  });
  return { resetOrder, dbPrepaidIds, isDbOverride, setAllPrepaidMutation, replacePrepaidMutation };
}
