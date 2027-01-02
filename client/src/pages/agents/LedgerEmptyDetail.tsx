import { BookOpen } from "lucide-react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";

/** The statement side of a ledger before an account is picked. */
export function LedgerEmptyDetail({ title, description }: { title: string; description: string }) {
  return (
    <div className={cn(SURFACE_CLASS, "flex h-full min-h-72 items-center justify-center")}>
      <div className="flex max-w-xs flex-col items-center gap-4 px-4 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <BookOpen className="h-7 w-7" aria-hidden="true" />
        </div>
        <div>
          <p className="text-base font-semibold">{title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
    </div>
  );
}
