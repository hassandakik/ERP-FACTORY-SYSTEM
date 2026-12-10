import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getApiRequest } from "@/lib/factoryApi";
import type { PayrollActionEnv } from "./payrollContracts";
import { errorMessage } from "./payrollUtils";

/** The shared write environment every payroll feature hook receives. */
export function usePayrollActionEnv(): PayrollActionEnv {
  const appMode = useAppMode();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  return {
    apiRequest: getApiRequest(appMode),
    companyId: selectedCompany?.id,
    toast,
    showError: (title) => (error) => toast({ title, description: errorMessage(error), variant: "destructive" }),
    assertCanChangeRecords: () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    },
    canChangeExistingRecords: recordChanges.allowed,
    changeDisabledReason: recordChanges.reason,
    canCreate: recordChanges.canCreate,
  };
}
