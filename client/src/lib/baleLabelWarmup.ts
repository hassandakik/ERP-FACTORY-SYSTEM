import { labelBannerCompanyScope } from "./labelBannerCompanyState";
import { isDualPrinterMode, preloadQzTray, warmDualPrinterConnection } from "./zebraPrint";
import { warmBaleBarcodeImages } from "./baleLabelBarcodeAssets";

/** Warm only the print engine, never speculative tenant artwork. */
export function warmFactoryLabelPrinting(): void {
  if (!isDualPrinterMode()) return;
  void preloadQzTray().catch(() => undefined);
  void import("./baleLabelPdf").catch(() => undefined);
}

/** Start device discovery and exact-reference preparation at print intent. */
export function warmLabelPrintIntent(labels: readonly { referenceNumber: string }[] = []): void {
  const scope = labelBannerCompanyScope();
  if (scope.transitioning || !scope.companyId || !isDualPrinterMode()) return;
  warmFactoryLabelPrinting();
  warmDualPrinterConnection();
  if (labels.length) void warmBaleBarcodeImages(labels.map((label) => label.referenceNumber)).catch(() => undefined);
}
