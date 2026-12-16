import { useMutation, useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { getErrorDetails } from "@shared/errorUtils";

type ApprovalState = {
  allowed: boolean;
  canReview: boolean;
  status: string;
  pending: Array<{ id: number; requestedByUsername: string }>;
};
type ApprovalAction = { action: "request" } | { action: "approve" | "reject"; requestId: number };

export function useIgnoreProformaApproval(orderId: number | null, enabled: boolean) {
  const mode = useAppMode();
  const request = getApiRequest(mode);
  const { toast } = useToast();
  const url = `${API.factory.customerOrders.path}/${orderId}/ignore-proforma`;
  const query = useQuery<ApprovalState>({
    queryKey: [url],
    enabled: !!orderId && enabled,
    queryFn: async () => (await request("GET", url)).json(),
    staleTime: 0,
    refetchInterval: 5000,
    refetchIntervalInBackground: false,
  });
  const mutation = useMutation({
    mutationFn: async (body: ApprovalAction) => {
      const response = await request("POST", url, body);
      return response.json() as Promise<{ status: string }>;
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: [url] });
      toast({ title: "Ignore Proforma", description: result.status === "pending"
        ? "Approval requested from Factory Admins and Owners."
        : `Request ${result.status}.` });
    },
    onError: (error) => {
      void queryClient.invalidateQueries({ queryKey: [url] });
      toast({ title: "Ignore Proforma", description: getErrorDetails(error).message, variant: "destructive" });
    },
  });
  return { query, mutation };
}
