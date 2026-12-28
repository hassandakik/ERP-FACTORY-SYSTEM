import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Heading of one card on the Create Invoice page. */
export function InvoiceSectionTitle({
  icon: Icon,
  className,
  children,
}: {
  icon: LucideIcon;
  className?: string;
  children: ReactNode;
}) {
  return (
    <h2 className={cn("flex items-center gap-2 text-base font-semibold", className)}>
      <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
      {children}
    </h2>
  );
}
