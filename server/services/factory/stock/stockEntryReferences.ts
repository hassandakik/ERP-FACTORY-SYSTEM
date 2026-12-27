export function validateExistingReferences(existingBarcodes: { referenceNumber: string }[], allIntendedRefs: string[]) {
  const existingRefSet = new Set(existingBarcodes.map((b) => b.referenceNumber));

  const conflicting = allIntendedRefs.filter((ref) => existingRefSet.has(ref));
  if (conflicting.length > 0) {
    throw new Error(
      `Barcodes already exist in system: ${conflicting.slice(0, 10).join(", ")}${conflicting.length > 10 ? ` and ${conflicting.length - 10} more` : ""}`
    );
  }
}
