// Extracted from ./TabAgentDuty.tsx
import { useEffect } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { AgentDutyCompanySection } from "./types";

/** Loads the notes and manual entries of the open company's cards in two requests instead of two per card. */
export function useAgentCardPrefetch(sections: AgentDutyCompanySection[], combined: boolean) {
  useEffect(() => {
    // With every company together the report already carries the notes and entries of each one.
    if (combined) return;
    const uniqueCompanyIds = [...new Set(sections.map((s) => s.companyId))];
    for (const cid of uniqueCompanyIds) {
      if (!Number.isSafeInteger(cid) || cid <= 0) continue;
      apiRequest("GET", `/api/git/agent-notes-bulk/${cid}`)
        .then((r) => r.json())
        .then((body: { notes: { agentName: string; note: string }[] }) => {
          for (const { agentName, note } of body.notes) {
            const key = `/api/git/agent-note/${cid}/${encodeURIComponent(agentName)}`;
            if (!queryClient.getQueryData([key])) queryClient.setQueryData([key], { note });
          }
        })
        .catch(() => {
          // Note prefetch is a cache warm-up; each note query fetches on its own otherwise.
        });

      apiRequest("GET", `/api/git/agent-adjustments-bulk/${cid}`)
        .then((r) => r.json())
        .then(
          (body: { byAgent: Record<string, { id: number; description: string; amount: number; type: string }[]> }) => {
            for (const [agentName, adjustments] of Object.entries(body.byAgent)) {
              const key = `/api/git/agent-adjustments/${cid}/${encodeURIComponent(agentName)}`;
              if (!queryClient.getQueryData([key])) queryClient.setQueryData([key], adjustments);
            }
            const section = sections.find((s) => s.companyId === cid);
            if (section) {
              for (const agent of section.agents) {
                const key = `/api/git/agent-adjustments/${cid}/${encodeURIComponent(agent.agentName)}`;
                if (!queryClient.getQueryData([key])) queryClient.setQueryData([key], []);
              }
            }
          }
        )
        .catch(() => {
          // Adjustment prefetch is a cache warm-up; each query fetches on its own otherwise.
        });
    }
  }, [combined, sections]);
}
