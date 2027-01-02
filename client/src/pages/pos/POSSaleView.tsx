// ERP POS sale screen layout: header, desktop workspace with the sale settings, the
// phone layout, and the feature dialogs rendered beside them.
import type { ReactNode } from "react";
import { POSHeader, type POSHeaderProps } from "./pos-components/POSHeader";
import { PosCheckoutStrip, type PosCheckoutStripProps } from "./pos-components/PosCheckoutStrip";
import { PosMobileLayout, type PosMobileLayoutProps } from "./pos-components/PosMobileLayout";
import { PosSaleScreen } from "./pos-components/PosSaleLayout";
import { GoldenCoastPosReadinessAlert } from "./pos-components/GoldenCoastPosReadinessAlert";
import { POSDesktopWorkspace, type POSDesktopWorkspaceProps } from "./POSDesktopWorkspace";

export interface POSSaleViewProps {
  header: POSHeaderProps;
  settings: PosCheckoutStripProps;
  /** Golden Coast refuses sales until its setup issues are fixed. */
  goldenCoast: { blocked: boolean; blockers?: string[] };
  desktop: Omit<POSDesktopWorkspaceProps, "checkout">;
  mobile: PosMobileLayoutProps;
  dialogs: ReactNode;
}

export function POSSaleView({ header, settings, goldenCoast, desktop, mobile, dialogs }: POSSaleViewProps) {
  return (
    <PosSaleScreen variant="erp">
      <POSHeader {...header} />
      {goldenCoast.blocked && <GoldenCoastPosReadinessAlert blockers={goldenCoast.blockers} />}
      <POSDesktopWorkspace {...desktop} checkout={<PosCheckoutStrip {...settings} />} />
      {/* ── Mobile layout ── */}
      <PosMobileLayout {...mobile} />
      {dialogs}
    </PosSaleScreen>
  );
}
