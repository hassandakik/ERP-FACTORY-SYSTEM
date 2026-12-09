import { FactoryWorkerDetailView } from "./factoryworkerdetail/FactoryWorkerDetailView";
import { useFactoryWorkerDetailModel } from "./factoryworkerdetail/useFactoryWorkerDetailModel";

// The worker's bales are requested with ?profile=worker-bales-summary by
// useFactoryWorkerDetailRecords, so this page no longer patches window.fetch.
export default function FactoryWorkerDetail() {
  const model = useFactoryWorkerDetailModel();
  return <FactoryWorkerDetailView model={model} />;
}
