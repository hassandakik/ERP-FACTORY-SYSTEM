import { FailedLoadBanner } from "@/components/FailedLoadBanner";
import { LazyOfflineBanner } from "@/components/LazyOfflineBanner";

/** The notices every part of the app shows above its pages. */
export function ShellBanners({ allowPosCashPilot = false }: { allowPosCashPilot?: boolean }) {
  return (
    <>
      <LazyOfflineBanner allowPosCashPilot={allowPosCashPilot} />
      <FailedLoadBanner />
    </>
  );
}
