/**
 * Full-bleed scan feedback overlays for the container loading scanner.
 *
 * Success and hard errors flash centre-screen. Proforma soft rejections stay
 * below the header so the scanner remains visible. A dedicated button is
 * required to confirm a rejected bale; repeated scanner reads are not approval.
 */
/**
 * Only the four scan-state flags are needed, so both loading scanners (factory
 * and ERP) can share these overlays without sharing a model type.
 */
export interface ScanOverlayState {
  showScanSuccessPopup: boolean;
  showScanErrorPopup: boolean;
  pendingBypassOverloadRef: string | null;
  pendingBypassBaleRef: string | null;
}

function CenterBanner({ className, lines }: { className: string; lines: [string, string] }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
      <div className={className}>
        <div className="text-5xl font-black tracking-wide drop-shadow-md">{lines[0]}</div>
        <div className="text-5xl font-black tracking-wide drop-shadow-md">{lines[1]}</div>
      </div>
    </div>
  );
}

function BypassBanner({ className, title, subtitle }: { className: string; title: string; subtitle: string }) {
  return (
    <div
      className="fixed inset-x-0 top-0 z-50 flex items-center justify-center pointer-events-none"
      style={{ top: "4rem" }}
    >
      <div className={className}>
        <div className="text-3xl font-black tracking-wide">{title}</div>
        <div className="text-2xl font-bold mt-1">{subtitle}</div>
      </div>
    </div>
  );
}

export function ScanOverlays({ model }: { model: ScanOverlayState }) {
  return (
    <>
      {model.showScanSuccessPopup && (
        <CenterBanner
          className="bg-green-500 text-white rounded-xl px-16 py-10 shadow-2xl border-4 border-success-soft-border text-center"
          lines={["SCANNED", "SUCCESSFULLY"]}
        />
      )}
      {model.showScanErrorPopup && (
        <CenterBanner
          className="bg-destructive text-white rounded-xl px-16 py-10 shadow-2xl border-4 border-destructive-soft-border text-center"
          lines={["SCAN ERROR", "TRY AGAIN"]}
        />
      )}
      {model.pendingBypassOverloadRef !== null && (
        <BypassBanner
          className="bg-orange-500 text-white rounded-xl px-12 py-6 shadow-2xl border-4 border-warning text-center"
          title="QUANTITY EXCEEDED"
          subtitle="Confirm the override in the scan controls"
        />
      )}
      {model.pendingBypassBaleRef !== null && (
        <BypassBanner
          className="bg-amber-400 text-warning-soft-foreground rounded-xl px-12 py-6 shadow-2xl border-4 border-warning text-center"
          title="ITEM NOT REQUESTED"
          subtitle="Confirm the override in the scan controls"
        />
      )}
    </>
  );
}
