import { lazy, Suspense } from "react";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "@/lib/featureFlags";
import { OFFLINE_PAGE_READS_ENABLED } from "@/lib/offlineReadFeature";

const Banner = lazy(() => import("./OfflineBanner").then((module) => ({ default: module.OfflineBanner })));

export function LazyOfflineBanner({ allowPosCashPilot = false }: { allowPosCashPilot?: boolean }) {
  if (!OFFLINE_MODE_ENABLED && !OFFLINE_PAGE_READS_ENABLED && !(allowPosCashPilot && OFFLINE_POS_CASH_ENABLED)) {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <Banner allowPosCashPilot={allowPosCashPilot} />
    </Suspense>
  );
}
