// Extracted from ./useFactoryCustomersState.ts
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { API } from "@/lib/api/endpoints";

export function useCreateMutation(
  toast: ReturnType<typeof useToast>["toast"],
  setIsCreateOpen: React.Dispatch<React.SetStateAction<boolean>>,
  resetForm: () => void
) {
  return useRecordChangeMutation({
    mutationFn: async (data: {
      legalName: string;
      phone?: string;
      openingBalance?: string;
      openingBalanceSide?: string;
      paymentTermsDays?: number;
    }) => {
      return await factoryApiRequest("POST", API.factory.customers.path, data);
    },
    onSuccess: () => {
      toast({ title: "Created", description: "Customer created" });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
      setIsCreateOpen(false);
      resetForm();
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });
}
