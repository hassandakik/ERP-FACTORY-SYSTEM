import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { API } from "./FactoryTransportersPaymentDialog";
export function useCreateTransporter(onClose: () => void) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");

  const create = useMutation({
    mutationFn: () => apiRequest("POST", API, { name, phone, notes }),
    onSuccess: () => {
      toast({ title: "Transporter created" });
      void queryClient.invalidateQueries({ queryKey: [API] });
      setName("");
      setPhone("");
      setNotes("");
      onClose();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  return { name, setName, phone, setPhone, notes, setNotes, create };
}
