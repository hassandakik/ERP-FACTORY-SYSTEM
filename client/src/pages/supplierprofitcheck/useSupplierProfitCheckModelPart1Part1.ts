// Extracted from ./useSupplierProfitCheckModelPart1.ts
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";

export function useSupplierProfitCheckModelPart1Part1() {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  return { selectedCompany, toast };
}
