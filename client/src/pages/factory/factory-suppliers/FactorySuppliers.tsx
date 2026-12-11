import { FactorySuppliersView } from "./FactorySuppliersView";
import { useFactorySuppliersModel } from "./useFactorySuppliersModel";

export default function FactorySuppliers() {
  const model = useFactorySuppliersModel();
  return <FactorySuppliersView model={model} />;
}
