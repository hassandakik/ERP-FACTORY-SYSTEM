import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function InventoryDisclosure({
  label,
  icon: Icon,
  children,
  overlay = false,
}: {
  label: string;
  icon: LucideIcon;
  children: ReactNode;
  overlay?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const node = ref.current;
    function dismiss(e: PointerEvent) {
      if (
        node &&
        e.target instanceof Element &&
        !node.contains(e.target) &&
        !e.target.closest('[role="dialog"],[role="alertdialog"]')
      )
        node.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  return (
    <details
      ref={ref}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className={overlay ? "absolute end-2 top-2 z-20" : "relative"}
      onKeyDown={(e) => {
        if (e.key === "Escape" && e.currentTarget.contains(e.target as Node)) {
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary
        aria-label={label}
        title={label}
        className={cn(
          "flex cursor-pointer list-none items-center justify-center rounded-xl border shadow-sm focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden",
          overlay ? "size-9 bg-background/95 text-foreground" : "size-11 bg-card hover:bg-muted"
        )}
      >
        <Icon className="size-5" />
      </summary>
      <div
        className={cn(
          "absolute end-0 z-40 mt-1 flex max-h-[60vh] max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-auto rounded-xl border bg-popover p-2 text-popover-foreground shadow-xl",
          overlay ? "w-60" : "w-max"
        )}
      >
        {children}
      </div>
    </details>
  );
}
