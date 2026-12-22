export function printLabel(
  ready: boolean,
  busy: boolean,
  printing: boolean,
  receiptMode: boolean,
  totalLabels: number
) {
  return ready
    ? "Print now"
    : busy || printing
      ? "Preparing…"
      : receiptMode
        ? totalLabels
          ? `Print next batch (${totalLabels})`
          : "Select labels"
        : `Print labels (${totalLabels})`;
}

export function isPrintDisabled(
  ready: boolean,
  printing: boolean,
  totalLabels: number,
  receiptMode: boolean,
  selectedPending: number
) {
  return !ready && (printing || !totalLabels || (receiptMode && !selectedPending));
}
