export function destinationPurchaseNarration(containerNumber: string, supplierCode: string): string {
  return [containerNumber.trim(), supplierCode.trim()].filter(Boolean).join(" - ");
}

type LegacyPurchaseData = { id: number; companyId: number; description: string; voucherType: "Purchase" };
type LegacyPurchaseItem = { _type: "voucher"; data: LegacyPurchaseData };

export function isLegacyLinkedPurchase(item: unknown, companyId: number): item is LegacyPurchaseItem {
  if (!item || typeof item !== "object" || !("_type" in item) || item._type !== "voucher" || !("data" in item)) {
    return false;
  }
  const data = item.data;
  return (
    !!data &&
    typeof data === "object" &&
    "id" in data &&
    typeof data.id === "number" &&
    Number.isSafeInteger(data.id) &&
    data.id > 0 &&
    "companyId" in data &&
    data.companyId === companyId &&
    "voucherType" in data &&
    data.voucherType === "Purchase" &&
    "description" in data &&
    typeof data.description === "string" &&
    data.description.includes(" linked container purchase - ")
  );
}

export type VerifiedDestinationPurchase = {
  voucherId: number | null;
  containerNumber: string;
  supplierCode: string;
};

export function projectLegacyLinkedPurchases(
  items: unknown[],
  companyId: number,
  verified: readonly VerifiedDestinationPurchase[]
): unknown[] {
  const byId = new Map<number, VerifiedDestinationPurchase | null>();
  for (const match of verified) {
    if (match.voucherId === null) continue;
    byId.set(match.voucherId, byId.has(match.voucherId) ? null : match);
  }
  return items.map((item) => {
    if (!isLegacyLinkedPurchase(item, companyId)) return item;
    const match = byId.get(item.data.id);
    if (
      !match?.supplierCode.trim() ||
      !match.containerNumber.trim() ||
      !item.data.description.endsWith(" linked container purchase - " + match.containerNumber.trim())
    )
      return item;
    return {
      ...item,
      data: { ...item.data, description: destinationPurchaseNarration(match.containerNumber, match.supplierCode) },
    };
  });
}
