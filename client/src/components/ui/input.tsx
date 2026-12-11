import * as React from "react";

import { useDialogFrame } from "@/components/ui/phone-sheet";
import { cn } from "@/lib/utils";

type InputProps = React.ComponentProps<"input"> & {
  /**
   * Keep `autoFocus` inside phone bottom sheets. By default a phone sheet does not focus its first
   * field on open, because the keyboard would cover half the sheet before the user has read it.
   * Scanner fields that must take input immediately opt back in.
   */
  keepAutoFocusOnPhone?: boolean;
};

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, inputMode, autoFocus, keepAutoFocusOnPhone, onWheel, ...props }, ref) => {
    const { sheet } = useDialogFrame();
    const isNumber = type === "number";
    return (
      <input
        type={type}
        // Number fields open the number pad on phones instead of the full keyboard.
        inputMode={inputMode ?? (isNumber ? "decimal" : undefined)}
        autoFocus={autoFocus && (!sheet || keepAutoFocusOnPhone)}
        onWheel={
          isNumber
            ? (event) => {
                // A scroll wheel over a focused number field would silently change its value.
                if (document.activeElement === event.currentTarget) event.currentTarget.blur();
                onWheel?.(event);
              }
            : onWheel
        }
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background transition-[border-color,box-shadow,background-color] duration-150 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm motion-reduce:transition-none",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
