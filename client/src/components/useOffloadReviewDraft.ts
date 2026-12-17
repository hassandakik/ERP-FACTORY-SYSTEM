import { z } from "zod";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { getOfflineBackgroundTransport } from "@/lib/offline/offlineBackgroundTransport";
import { useOfflineReviewDraft } from "./useOfflineReviewDraft";
import { offlineApi } from "@/lib/api/offlineEndpoints";

const offloadDraft = z.strictObject({
  locationId: z.number().int().positive().nullable(),
  offloadDate: z.iso.date(),
  duties: z.string().max(32),
  dutiesAccountId: z.string().max(20),
  transportFees: z.string().max(32),
  transportAccountId: z.string().max(20),
  additionalCharges: z
    .array(
      z.strictObject({
        id: z.string().max(100),
        description: z.string().max(500),
        amount: z.string().max(32),
        ledgerAccountId: z.string().max(20),
      })
    )
    .max(500),
});
type Draft = z.infer<typeof offloadDraft>;
type Toast = Parameters<typeof useOfflineReviewDraft<Draft>>[0]["toast"];

export function useOffloadReviewDraft(options: {
  open: boolean;
  containerId: number;
  eligible: boolean;
  values: Draft;
  restore: (draft: Draft) => void;
  toast: Toast;
}) {
  const { open, containerId, eligible, values, restore, toast } = options;
  const draft = useOfflineReviewDraft({
    kind: "container-offload",
    target: String(containerId),
    enabled: open && eligible,
    canSave: true,
    snapshot: () => values,
    parse: (value) => offloadDraft.parse(value),
    restore,
    toast,
  });
  return {
    ...draft,
    assertLiveReceiving: async () => {
      if (!draft.currentDraft()) return;
      if (!eligible)
        throw new Error("The saved receipt is no longer eligible. Reopen the container and review live status.");
      const scope = captureCompanyReadSnapshot();
      const transport = getOfflineBackgroundTransport();
      if (!transport || isKnownOffline() || !scope.companyId)
        throw new Error("Reconnect and verify the container before posting.");
      const response = await transport(`${offlineApi.containers}/${containerId}`, {
        credentials: "include",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout?.(15000),
      });
      if (!response.ok || response.redirected || response.headers.has("X-ERP-Offline-Snapshot")) {
        throw new Error("Live receiving status could not be verified. Nothing was posted.");
      }
      const live = (await response.json()) as {
        container?: { id?: number; companyId?: number; status?: string };
        linkedTrade?: unknown;
        offloadId?: number | null;
      };
      assertCompanyReadSnapshot(scope);
      if (
        live.container?.id !== containerId ||
        live.container.companyId !== scope.companyId ||
        live.container.status !== "OTW" ||
        live.linkedTrade ||
        live.offloadId != null
      ) {
        throw new Error(
          "The container is no longer an ordinary OTW receipt. Review its live status before continuing."
        );
      }
    },
  };
}
