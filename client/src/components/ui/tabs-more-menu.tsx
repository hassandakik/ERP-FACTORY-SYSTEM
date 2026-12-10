import * as React from "react";
import { Check } from "lucide-react";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/* The "More" overflow menu of the shared tab bar (see tabs.tsx). */

export type TabsMoreItem = {
  key: string;
  node: HTMLButtonElement;
  content: React.ReactNode;
  disabled: boolean;
  selected: boolean;
};

export function TabsMoreMenu({
  phone,
  open,
  onOpenChange,
  moreButton,
  listLabel,
  items,
  onChoose,
}: {
  phone: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  moreButton: React.ReactElement;
  listLabel: string;
  items: () => TabsMoreItem[];
  onChoose: (node: HTMLButtonElement) => void;
}) {
  return phone ? (
    <>
      {moreButton}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="ui-tabs-sheet rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>{listLabel}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-1" role="list">
            {items().map((item) => (
              <button
                key={item.key}
                type="button"
                role="listitem"
                disabled={item.disabled}
                aria-current={item.selected ? "true" : undefined}
                className="ui-tabs-sheet-item"
                onClick={() => onChoose(item.node)}
              >
                <span className="flex min-w-0 flex-1 items-center gap-3">{item.content}</span>
                {item.selected ? <Check className="h-5 w-5 shrink-0" aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  ) : (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{moreButton}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        {items().map((item) => (
          <DropdownMenuItem
            key={item.key}
            disabled={item.disabled}
            className="ui-tabs-menu-item"
            data-selected={item.selected ? "true" : undefined}
            onSelect={() => onChoose(item.node)}
          >
            <span className="flex min-w-0 flex-1 items-center gap-2">{item.content}</span>
            {item.selected ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
