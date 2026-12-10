import * as React from "react";

import { cn } from "@/lib/utils";
import {
  InsideTabPanelContext,
  TabsContext,
  TabsListContext,
  useIsomorphicLayoutEffect,
} from "@/components/ui/tabs-context";
import { useActiveTabVisibility } from "@/components/ui/tabs-geometry";

/* Tabs root, triggers and panels for the shared tab bar (see tabs.tsx). */

function Tabs({
  value: controlledValue,
  defaultValue,
  onValueChange,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}) {
  const id = React.useId();
  const [internalValue, setInternalValue] = React.useState<string | undefined>(defaultValue);

  const isControlled = controlledValue !== undefined;
  const activeValue = isControlled ? controlledValue : internalValue;

  const handleChange = React.useCallback(
    (val: string) => {
      if (!isControlled) setInternalValue(val);
      onValueChange?.(val);
    },
    [isControlled, onValueChange]
  );

  return (
    <TabsContext.Provider value={{ id, value: activeValue, onValueChange: handleChange }}>
      <div className={cn("min-w-0", className)} {...props}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

/** Registers a tab with its list so "More" can show it, and reports where it sits. */
export function useTabEntry(
  localRef: React.RefObject<HTMLButtonElement | null>,
  content: React.ReactNode,
  disabled: boolean
) {
  const list = React.useContext(TabsListContext);
  const key = React.useId();

  useIsomorphicLayoutEffect(() => {
    if (!list) return;
    list.entries.current.set(key, { node: localRef.current, content, disabled });
  });

  useIsomorphicLayoutEffect(() => {
    if (!list) return;
    const entries = list.entries.current;
    return () => {
      entries.delete(key);
    };
  }, [list, key]);

  return {
    key,
    overflowHidden: list?.hidden.includes(key) ?? false,
    promoted: list?.promoted === key,
  };
}

export const triggerClasses =
  "ui-tab focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

export function useMergedButtonRef(ref: React.ForwardedRef<HTMLButtonElement>) {
  const localRef = React.useRef<HTMLButtonElement | null>(null);
  const setRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      localRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref]
  );
  return [localRef, setRef] as const;
}

// For hubs that render their panels directly (rather than using TabsContent),
// use this button inside TabsList to keep existing navigation logic intact.
const PillTabButton = React.forwardRef<
  HTMLButtonElement,
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-selected"> & { selected: boolean }
>(({ selected, className, children, disabled, ...props }, ref) => {
  const [localRef, setRef] = useMergedButtonRef(ref);
  const entry = useTabEntry(localRef, children, Boolean(disabled));

  useActiveTabVisibility(localRef, selected);

  return (
    <button
      ref={setRef}
      type="button"
      role="tab"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      data-state={selected ? "active" : "inactive"}
      data-tab-key={entry.key}
      data-overflow={entry.overflowHidden ? "hidden" : undefined}
      data-promoted={entry.promoted ? "true" : undefined}
      className={cn(triggerClasses, className)}
      {...props}
    >
      {children}
    </button>
  );
});
PillTabButton.displayName = "PillTabButton";

const TabsContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { value: string }>(
  ({ className, value, children, ...props }, ref) => {
    const ctx = React.useContext(TabsContext);

    if (ctx.value !== undefined && ctx.value !== value) return null;

    return (
      <div
        ref={ref}
        role="tabpanel"
        id={`${ctx.id}-panel-${value}`}
        aria-labelledby={`${ctx.id}-tab-${value}`}
        data-state={ctx.value === value ? "active" : "inactive"}
        className={cn(
          "mt-4 min-w-0 ring-offset-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          className
        )}
        {...props}
      >
        <InsideTabPanelContext.Provider value={true}>{children}</InsideTabPanelContext.Provider>
      </div>
    );
  }
);
TabsContent.displayName = "TabsContent";

export { Tabs, TabsContent, PillTabButton };
