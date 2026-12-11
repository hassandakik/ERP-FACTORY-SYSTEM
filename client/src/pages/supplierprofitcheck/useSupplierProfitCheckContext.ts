// Extracted from ./useSupplierProfitCheckState.ts
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";

export function useSupplierProfitCheckContext() {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  return { selectedCompany, toast };
}
