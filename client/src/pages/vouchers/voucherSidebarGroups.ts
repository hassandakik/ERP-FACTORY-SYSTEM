import {
  ArrowDownCircle,
  ArrowUpCircle,
  BookOpen,
  ArrowLeftRight,
  SlidersHorizontal,
  FileText,
  ClipboardList,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { vouchersText } from "@/i18n/catalog/vouchers";

export type VoucherSidebarGroup = {
  label: string;
  color: string;
  items: { key: string; label: string; icon: LucideIcon }[];
};

/** Voucher type navigation groups. Returns a fresh array on every call (the page rebuilds it each render). */
export function buildVoucherSidebarGroups(): VoucherSidebarGroup[] {
  return [
    {
      label: vouchersText("vouchers.financial"),
      color: "#3b82f6",
      items: [
        { key: "payment", label: vouchersText("vouchers.payment"), icon: ArrowDownCircle },
        { key: "receipt", label: vouchersText("vouchers.receipt"), icon: ArrowUpCircle },
        { key: "journal", label: vouchersText("vouchers.journal"), icon: BookOpen },
      ],
    },
    {
      label: vouchersText("vouchers.adjustmentsGroup"),
      color: "#f59e0b",
      items: [
        { key: "transfer", label: vouchersText("vouchers.stockTransfer"), icon: ArrowLeftRight },
        { key: "transferorder", label: vouchersText("vouchers.transferOrder"), icon: ClipboardList },
        { key: "adjustment", label: vouchersText("vouchers.adjustment"), icon: SlidersHorizontal },
        { key: "creditnote", label: vouchersText("vouchers.creditNote"), icon: FileText },
      ],
    },
  ];
}
