import { FactorySettingsView } from "./FactorySettingsView";
import { useFactorySettingsModel } from "./useFactorySettingsModel";

export default function FactorySettings() {
  const model = useFactorySettingsModel();
  return <FactorySettingsView model={model} />;
}
