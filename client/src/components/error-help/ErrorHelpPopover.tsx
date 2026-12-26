/** The box opened by ErrorHelpButton. Loaded on the first click, so no page pays for it. */
import type { RefObject } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { RecentApiError } from "@/lib/error-help/recentApiErrors";
import { ErrorHelpPanel } from "./ErrorHelpPanel";

export interface OpenedHelp {
  text: string;
  error: RecentApiError | undefined;
  shownAt: number;
}

interface ErrorHelpPopoverProps {
  help: OpenedHelp;
  button: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

export default function ErrorHelpPopover({ help, button, onClose }: ErrorHelpPopoverProps) {
  return (
    <Popover open onOpenChange={onClose}>
      <PopoverAnchor virtualRef={button as RefObject<HTMLButtonElement>} />
      <PopoverContent
        className="max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto"
        align="start"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          button.current?.focus();
        }}
        // The button closes the box itself; closing here first would make its click open it again.
        onInteractOutside={(event) => {
          if (event.target instanceof Node && button.current?.contains(event.target)) event.preventDefault();
        }}
      >
        <ErrorHelpPanel {...help} />
      </PopoverContent>
    </Popover>
  );
}
