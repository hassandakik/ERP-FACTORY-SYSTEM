import { saveErrorToast } from "@/lib/saveErrorToast";

import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { API } from "./FactoryTransportersPaymentDialog";
export function useCreateTransporter(onClose: () => void) {
  const { toast } = useToast();
  const create = useMutation({
    mutationFn: (input: { name: string; phone: string; notes: string }) => apiRequest("POST", API, input),
    onSuccess: () => {
      toast({ title: "Transporter created" });
      void queryClient.invalidateQueries({ queryKey: [API] });

      onClose();
    },
    onError: saveErrorToast(toast, { title: "Save failed" }),
  });

  return create;
}
