import { voucherTypeTone, tonePillClass } from "./statusColors";

export type VoucherBadgeStyle = {
  variant: "default" | "secondary" | "destructive" | "outline";
  className?: string;
};

/** Voucher-type badge for `<Badge>`; colours come from the shared map in statusColors. */
export function getVoucherTypeBadge(type: string): VoucherBadgeStyle {
  const tone = voucherTypeTone(type);
  return tone ? { variant: "outline", className: tonePillClass(tone) } : { variant: "outline" };
}
