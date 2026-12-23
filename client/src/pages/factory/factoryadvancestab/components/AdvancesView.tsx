import { useCompany } from "@/contexts/CompanyContext";
import { AdvancesPanel } from "../advances/AdvancesPanel";
import { useAdvancesModel } from "../advances/useAdvancesModel";

/** Starts over for each company, so nothing chosen in one can be sent for another. */
export function AdvancesView() {
  const { selectedCompany } = useCompany();
  return <CompanyAdvances key={selectedCompany?.id} />;
}

function CompanyAdvances() {
  const model = useAdvancesModel();
  return <AdvancesPanel model={model} />;
}
