import { useCompany } from "@/contexts/CompanyContext";
import { SupplierProfitCheckView } from "./supplierprofitcheck/SupplierProfitCheckView";
import { useSupplierProfitCheckSafeModel } from "./supplierprofitcheck/useSupplierProfitCheckSafeModel";

function SupplierProfitCheckForCompany({ embedded }: { embedded: boolean }) {
  const model = useSupplierProfitCheckSafeModel();
  return <SupplierProfitCheckView model={model} embedded={embedded} />;
}

export default function SupplierProfitCheck({ embedded = false }: { embedded?: boolean } = {}) {
  const { selectedCompany } = useCompany();

  // Do not start company-owned queries until the server/session company has
  // finished synchronizing. The key forces a clean model when companies switch
  // so supplier, proforma, quantity, and override state cannot bleed across.
  if (!selectedCompany) return null;
  return <SupplierProfitCheckForCompany key={selectedCompany.id} embedded={embedded} />;
}
