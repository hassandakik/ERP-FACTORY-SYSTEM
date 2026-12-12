import { FactoryWorkerDetailView } from "./FactoryWorkerDetailView";
import { useFactoryWorkerDetailModel } from "./useFactoryWorkerDetailModel";

// The worker's bales are requested with ?profile=worker-bales-summary by
// useFactoryWorkerDetailRecords, so this page no longer patches window.fetch.
export default function FactoryWorkerDetail() {
  const model = useFactoryWorkerDetailModel();
  return <FactoryWorkerDetailView model={model} />;
}
