import { BarcodeLookupView } from "./BarcodeLookupView";
import { useBarcodeLookupModel } from "./useBarcodeLookupModel";

export default function BarcodeLookup() {
  const model = useBarcodeLookupModel();
  return <BarcodeLookupView model={model} />;
}
