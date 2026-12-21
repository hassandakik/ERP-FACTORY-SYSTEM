import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { gcOffloadIdFromView } from "@shared/goldenCoastDaybookIds";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { confirmAction, promptText } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { voidAsync } from "@/lib/voidAsync";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";

export function GoldenCoastReverseOffload({ offload }: { offload: OffloadDetailData }) {
  const role = useOptionalCompany()?.selectedCompany?.role;
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const submitting = useRef(false);
  const sourceId = gcOffloadIdFromView(offload.id);
  const mutation = useMutation({
    mutationFn: async (reason: string) => {
      if (sourceId === null) throw new Error("Invalid Golden Coast offload");
      const requestId = crypto.randomUUID();
      const response = await apiRequest("POST", `${API.sp.offloads.path}/${sourceId}/reverse`, {
        reason,
        confirmation: "REVERSE SP OFFLOAD",
        idempotencyKey: requestId,
        clientRequestId: requestId,
        reversalDate: offload.offloadedAt.slice(0, 10),
      });
      return response.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^\/api\/(?:sp\/|offloads|containers|daybook|tracking|inventory|stock|vouchers|ledger-accounts|accounts|account-statement|stats|net-position)/.test(
            String(queryKey[0])
          ),
      });
      navigate("/tracking");
      toast({
        title: "Offload reversed",
        description: "Offload the container again and select the corrected charge account.",
      });
    },
    onError: (error: Error) =>
      toast({ title: "Offload not reversed", description: error.message, variant: "destructive" }),
  });
  if (sourceId === null || !["Admin", "Developer"].includes(role ?? "")) return null;
  const reverse = async () => {
    if (submitting.current) return;
    submitting.current = true;
    try {
      const reason = await promptText({
        title: "Reason for reversal",
        label: "Reason",
        minLength: 5,
        description: "Explain which offload details need correcting.",
        confirmText: "Continue",
      });
      if (!reason) return;
      const confirmed = await confirmAction({
        title: "Reverse Offload?",
        description:
          "This reverses the original stock receipt and charge journal on the offload date. The purchase remains in Goods OTW. You can then offload the container again.",
        tone: "destructive",
        confirmText: "Reverse Offload",
        requirePhrase: "REVERSE SP OFFLOAD",
        details: [{ label: "Container", value: offload.containerNumber }],
      });
      if (confirmed) await mutation.mutateAsync(reason.trim()).catch(() => undefined);
    } finally {
      submitting.current = false;
    }
  };
  return (
    <Button
      variant="destructive"
      disabled={mutation.isPending}
      onClick={voidAsync(reverse)}
      data-testid="button-reverse-golden-coast-offload"
    >
      Reverse Offload
    </Button>
  );
}
