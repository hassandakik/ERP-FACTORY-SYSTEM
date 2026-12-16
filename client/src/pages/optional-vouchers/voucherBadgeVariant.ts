// Extracted from ./useOptionalVouchersState.tsx
export function buildGetTypeBadgeVariant() {
  const voucherTypes = [
    "Sales",
    "Payment",
    "Receipt",
    "Journal",
    "Stock Transfer",
    "Purchase",
    "Contra",
    "Credit Note",
    "Debit Note",
  ];

  const getTypeBadgeVariant = (type: string): "default" | "secondary" | "outline" => {
    switch (type) {
      case "Sales":
        return "default";
      case "Payment":
        return "secondary";
      case "Receipt":
        return "outline";
      default:
        return "secondary";
    }
  };
  return { getTypeBadgeVariant, voucherTypes };
}
