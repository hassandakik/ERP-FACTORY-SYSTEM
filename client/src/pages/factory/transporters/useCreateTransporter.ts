import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { API } from "./FactoryTransportersPaymentDialog";

export function useCreateTransporter(onClose: () => void) {
  const { toast } = useToast();
  return useMutation({
    mutationFn: (values: { name: string; phone: string; notes: string }) => apiRequest("POST", API, values),
    onSuccess: () => {
      toast({ title: "Transporter created" });
      void queryClient.invalidateQueries({ queryKey: [API] });
      onClose();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });
}
