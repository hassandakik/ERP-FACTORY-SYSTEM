import { useContext, type ReactNode } from "react";
import { PageHeadingContext } from "@/components/pageHeaderLevel";
import { cn } from "@/lib/utils";

/**
 * The page's main heading where the full PageHeader does not fit: a sale screen, a scan screen's
 * banner, sign-in, or the title of a printed sheet. Everywhere else, use PageHeader.
 */
export function PlainPageTitle({ children, className }: { children: ReactNode; className?: string }) {
  const Heading = useContext(PageHeadingContext);
  return <Heading className={cn("text-xl font-bold", className)}>{children}</Heading>;
}
