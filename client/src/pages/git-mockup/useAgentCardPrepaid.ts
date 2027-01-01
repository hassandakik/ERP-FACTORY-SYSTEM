// Extracted from ./useAgentCardState.ts
import { useSaveAction } from "@/hooks/use-save-action";
import type { ClientErrorLike } from "@/lib/clientError";
import { useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { AgentDutySummary } from "./types";
import type { PrepaidDesignation } from "./AgentCardTypes";
import type { useAgentCardUiState } from "./useAgentCardUiState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog, gitMockupText } from "@/i18n/catalog/git-mockup";
import { refreshLists } from "@/lib/refreshGroups";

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
  const { t } = useModuleTranslation(gitMockupCatalog);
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
      if (!prepaidData) throw new Error(gitMockupText("git-mockup.thePrepaidContainersHave"));
      await queryClient.cancelQueries({ queryKey: prepaidQKey });
      const previous = queryClient.getQueryData(prepaidQKey);
      queryClient.setQueryData(prepaidQKey, { designations: containerIds.map((id) => ({ containerId: id })) });
      return { previous };
    },
    onSuccess: (_data, containerIds, context) => {
      refreshLists([prepaidQKey]);
      const prev =
        (context?.previous as { designations: { containerId: number }[] } | undefined)?.designations?.length ?? 0;
      if (containerIds.length > prev)
        toast({
          title: t("git-mockup.containerDesignatedAsPrepaid"),
          description: t("git-mockup.itNowAppearsAt"),
        });
    },
    onError: (e: ClientErrorLike, _vars, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData(prepaidQKey, context.previous);
      toast({ title: t("git-mockup.failedToUpdatePrepaid"), description: e.message, variant: "destructive" });
    },
  });

  const replacePrepaidMutation = useSaveAction({
    mutationFn: (body: { oldContainerId: number; newContainerId: number; confirmDifferentAmount?: boolean }) =>
      apiRequest("POST", `/api/git/agent-prepaid/${companyId}/${encodeURIComponent(agent.agentName)}/replace`, body),
    invalidate: [{ queryKey: prepaidQKey }],
    onSaved: () => {
      setReplaceTarget(null);
      setReplaceAmountWarning(null);
    },
    errorTitle: t("git-mockup.replaceFailed"),
  });
  return { resetOrder, dbPrepaidIds, isDbOverride, setAllPrepaidMutation, replacePrepaidMutation };
}
