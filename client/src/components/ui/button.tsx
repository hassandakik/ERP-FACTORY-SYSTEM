import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellText, shellCatalog } from "@/i18n/catalog/shell";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 motion-reduce:transition-none" +
    " hover-elevate active-elevate-2",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground border border-primary-border",
        destructive: "bg-destructive text-destructive-foreground border border-destructive-border",
        outline: "border border-(--button-outline) shadow-2xs active:shadow-none",
        secondary: "border bg-secondary text-secondary-foreground border-secondary-border",
        ghost: "border border-transparent",
      },
      size: {
        default: "min-h-9 px-4 py-2",
        sm: "min-h-8 rounded-md px-3 text-xs",
        lg: "min-h-10 rounded-md px-8",
        icon: "h-9 w-9",
        /** Top bar: finger-sized on phones, compact beside the title from tablets up. */
        bar: "h-10 gap-1.5 px-2 text-xs sm:h-8",
        /** The main action of a scan or stock-count screen, pressed with gloves or on the move. */
        touch: "min-h-11 px-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner and blocks the button. Give the text to show meanwhile: `isLoading={save.isPending && t("x.saving")}`. */
  isLoading?: boolean | string;
  loadingLabel?: string;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      isLoading = false,
      loadingLabel = shellText("shell.loading2"),
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    // Subscribes so the default texts above follow the language.
    useModuleTranslation(shellCatalog);
    const Comp = asChild ? Slot : "button";

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={!asChild ? disabled || Boolean(isLoading) : undefined}
        aria-disabled={disabled || Boolean(isLoading) || undefined}
        aria-busy={Boolean(isLoading) || undefined}
        {...props}
      >
        {asChild ? (
          // When asChild=true the Slot requires exactly one React element child.
          // Rendering the loading wrapper alongside children produces [null, child]
          // which trips Radix's single-element guard and throws.
          children
        ) : isLoading ? (
          <>
            <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <span>{typeof isLoading === "string" ? isLoading : loadingLabel}</span>
          </>
        ) : (
          children
        )}
      </Comp>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
