export type VoucherLiveData = {
  description: string;
  amountCurrency: string;
  amountUsd: string;
  fxRateToUsd: string;
  voucherNumber: string;
  effectiveDate: string | null;
};

export type OffloadSupplierInfo = { containerNumber: string; supplierName: string | null };

export function makeOffloadNarrationEnricher(offloadSupplierByRawStockId: Map<number, OffloadSupplierInfo>) {
  return (description: string, referenceId: number | null) => {
    if (!referenceId) return description;
    const info = offloadSupplierByRawStockId.get(referenceId);
    const supplierName = info?.supplierName?.trim();
    if (!info || !supplierName) return description;

    const marker = `container ${info.containerNumber}`;
    const markerIndex = description.indexOf(marker);
    if (markerIndex < 0) return description;

    const suffixStart = markerIndex + marker.length;
    const colonIndex = description.indexOf(":", suffixStart);
    if (colonIndex < 0) return description;

    return `${description.slice(0, suffixStart)} - ${supplierName}${description.slice(colonIndex)}`;
  };
}
