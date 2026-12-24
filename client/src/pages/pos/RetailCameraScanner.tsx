import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";

/** Kept as a compatibility alias for existing Retail POS screens. */
export function RetailCameraScanner({ onScan }: { onScan: (barcode: string) => void }) {
  return <MobileBarcodeScanner onScan={onScan} />;
}
