import * as React from "react";
import { Check, ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import "@/styles/ui-tabs.css";

/*
 * The one tab bar for every app (ERP, Factory, POS, Payroll, Properties, Settings).
 *
 * Pages only write <TabsList><TabsTrigger/></TabsList>; everything else is automatic:
 * - Blue segmented style with a sliding highlight (styles/ui-tabs.css, follows --primary).
 * - Phones: when every tab fits, the bar fills the width and tabs share it equally.
 * - Any width: tabs that do not fit move behind a "More" button (a bottom sheet on phones, a
 *   menu on tablets and desktops). A selected tab that would be hidden takes the last visible
 *   slot next to "More", so the current section is always on screen.
 * - Top-level bars stick under the shell header while the page scrolls; bars inside a tab
 *   panel or a dialog do not.
 * Do not restyle tabs per page: the shared look is the point.
 */

type TabsContextValue = {
  id: string;
  value: string | undefined;
  onValueChange: (value: string) => void;
};

const TabsContext = React.createContext<TabsContextValue>({
  id: "tabs",
  value: undefined,
  onValueChange: () => {},
});

/** True inside a TabsContent, so nested bars do not also stick to the top. */
const InsideTabPanelContext = React.createContext(false);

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

/* ------------------------------------------------------------------------------------------ */
/* Overflow ("More") bookkeeping                                                               */
/* ------------------------------------------------------------------------------------------ */

type TabEntry = {
  node: HTMLButtonElement | null;
  content: React.ReactNode;
  disabled: boolean;
};

type OverflowLayout = {
  /** Tab keys moved behind "More". */
  hidden: readonly string[];
  /** The selected tab, when it only fits by taking the slot next to "More". */
  promoted: string | null;
};

type TabsListContextValue = OverflowLayout & {
  entries: React.MutableRefObject<Map<string, TabEntry>>;
};

const EMPTY_LAYOUT: OverflowLayout = { hidden: [], promoted: null };

const TabsListContext = React.createContext<TabsListContextValue | null>(null);

const useIsomorphicLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/** Registers a tab with its list so "More" can show it, and reports where it sits. */
function useTabEntry(localRef: React.RefObject<HTMLButtonElement | null>, content: React.ReactNode, disabled: boolean) {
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

function sameLayout(a: OverflowLayout, b: OverflowLayout) {
  return (
    a.promoted === b.promoted && a.hidden.length === b.hidden.length && a.hidden.every((k, i) => k === b.hidden[i])
  );
}

function horizontalChrome(element: HTMLElement) {
  const style = getComputedStyle(element);
  return (
    (parseFloat(style.paddingLeft) || 0) +
    (parseFloat(style.paddingRight) || 0) +
    (parseFloat(style.borderLeftWidth) || 0) +
    (parseFloat(style.borderRightWidth) || 0)
  );
}

/**
 * Decides which tabs fit. Runs synchronously before paint: it briefly lays every tab out at its
 * natural width (data-measuring), reads the widths, then lets React apply the result.
 */
function computeOverflow(
  shell: HTMLElement,
  track: HTMLElement,
  list: HTMLElement,
  more: HTMLElement | null
): OverflowLayout {
  shell.dataset.measuring = "true";
  try {
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"][data-tab-key]')).filter(
      (tab) => tab.closest('[role="tablist"]') === list && !tab.closest("[hidden]")
    );
    const available = shell.clientWidth;
    if (tabs.length < 2 || available <= 0) return EMPTY_LAYOUT;

    const widths = tabs.map((tab) => tab.getBoundingClientRect().width);
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    const chrome = horizontalChrome(track);
    const total = widths.reduce((sum, w) => sum + w, 0) + gap * (tabs.length - 1) + chrome;
    if (total <= available + 0.5) return EMPTY_LAYOUT;

    const moreWidth = more?.getBoundingClientRect().width ?? 0;
    const budget = available - chrome - moreWidth - gap;
    const activeIndex = Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true")
    );

    // The selected tab always stays; the others fill the space in their order.
    let used = widths[activeIndex];
    const visible = new Set<number>([activeIndex]);
    for (let i = 0; i < tabs.length; i++) {
      if (i === activeIndex) continue;
      if (used + gap + widths[i] > budget) break;
      used += gap + widths[i];
      visible.add(i);
    }

    const hidden: string[] = [];
    let lastVisibleBeforeGap = -1;
    tabs.forEach((tab, i) => {
      if (visible.has(i)) {
        if (hidden.length === 0) lastVisibleBeforeGap = i;
      } else {
        hidden.push(tab.dataset.tabKey as string);
      }
    });
    const promoted = activeIndex > lastVisibleBeforeGap ? (tabs[activeIndex].dataset.tabKey as string) : null;
    return { hidden, promoted };
  } finally {
    delete shell.dataset.measuring;
  }
}

/** Slides the highlight under the selected tab. Positioned against the track. */
function placeIndicator(track: HTMLElement, list: HTMLElement, indicator: HTMLElement | null) {
  if (!indicator) return;
  const active = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  if (!active || active.closest('[role="tablist"]') !== list || active.offsetWidth === 0) {
    delete track.dataset.indicator;
    return;
  }
  const firstPlacement = track.dataset.indicator !== "ready";
  if (firstPlacement) indicator.style.transition = "none";
  indicator.style.width = `${active.offsetWidth}px`;
  indicator.style.height = `${active.offsetHeight}px`;
  indicator.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
  track.dataset.indicator = "ready";
  if (firstPlacement) {
    // Re-enable the slide after the first, instant placement.
    void indicator.offsetWidth;
    indicator.style.transition = "";
  }
}

/* ------------------------------------------------------------------------------------------ */
/* TabsList                                                                                    */
/* ------------------------------------------------------------------------------------------ */

type TabsListProps = React.HTMLAttributes<HTMLDivElement> & {
  variant?: "pill" | "underline";
  /** Stick under the shell header while scrolling. Defaults to on for top-level bars. */
  sticky?: boolean;
};

const TabsList = React.forwardRef<HTMLDivElement, TabsListProps>(
  ({ className, variant = "pill", sticky, onKeyDown, onFocusCapture, children, style, ...props }, ref) => {
    const insidePanel = React.useContext(InsideTabPanelContext);
    const shellRef = React.useRef<HTMLDivElement | null>(null);
    const trackRef = React.useRef<HTMLDivElement | null>(null);
    const listRef = React.useRef<HTMLDivElement | null>(null);
    const moreRef = React.useRef<HTMLButtonElement | null>(null);
    const indicatorRef = React.useRef<HTMLSpanElement | null>(null);
    const entries = React.useRef(new Map<string, TabEntry>());
    const [layout, setLayout] = React.useState<OverflowLayout>(EMPTY_LAYOUT);
    const [moreOpen, setMoreOpen] = React.useState(false);
    const phone = useErpPhoneLayout();
    const language = useOptionalApplicationLanguage();
    const moreLabel = language?.t("mobileNav.more") ?? "More";

    const setListRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        listRef.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      },
      [ref]
    );

    const relayout = React.useCallback(() => {
      const shell = shellRef.current;
      const track = trackRef.current;
      const list = listRef.current;
      if (!shell || !track || !list) return;
      const next = computeOverflow(shell, track, list, moreRef.current);
      setLayout((current) => (sameLayout(current, next) ? current : next));
      placeIndicator(track, list, indicatorRef.current);
    }, []);

    // Every render may change labels, the selection or which tabs exist.
    useIsomorphicLayoutEffect(() => {
      relayout();
    });

    React.useEffect(() => {
      const shell = shellRef.current;
      const list = listRef.current;
      if (!shell || !list) return;
      let frame = 0;
      const schedule = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(relayout);
      };
      const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
      resize?.observe(shell);
      const mutations = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
      mutations?.observe(list, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["aria-selected", "hidden"],
      });
      // Web fonts change label widths after the first measurement.
      void document.fonts?.ready.then(schedule);
      return () => {
        cancelAnimationFrame(frame);
        resize?.disconnect();
        mutations?.disconnect();
      };
    }, [relayout]);

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(event);
      if (event.defaultPrevented || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      // Alt+Left/Right (browser Back/Forward) and Ctrl/Meta+Home/End belong to the browser.
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      // Tabs behind "More" and legacy visually hidden tabs are skipped; "More" reaches them.
      const tabs = Array.from(
        event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')
      ).filter((tab) => tab.getClientRects().length > 0 && getComputedStyle(tab).visibility !== "hidden");
      if (!tabs.length) return;
      const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (currentIndex < 0) return;
      const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
      const previous = event.key === (rtl ? "ArrowRight" : "ArrowLeft");
      const nextIndex =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : (currentIndex + (previous ? -1 : 1) + tabs.length) % tabs.length;
      event.preventDefault();
      tabs[nextIndex].focus();
      tabs[nextIndex].click();
    };

    const overflowing = layout.hidden.length > 0;

    // "More" lists every tab in order, the selected one ticked.
    const moreItems = () => {
      const list = listRef.current;
      if (!list) return [];
      return Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"][data-tab-key]'))
        .filter((tab) => tab.closest('[role="tablist"]') === list && !tab.closest("[hidden]"))
        .map((tab) => {
          const key = tab.dataset.tabKey as string;
          const entry = entries.current.get(key);
          return {
            key,
            node: tab,
            content: entry?.content ?? tab.textContent,
            disabled: entry?.disabled ?? tab.disabled,
            selected: tab.getAttribute("aria-selected") === "true",
          };
        });
    };

    const choose = (node: HTMLButtonElement) => {
      setMoreOpen(false);
      node.click();
    };

    const moreButton = (
      <button
        ref={moreRef}
        type="button"
        className="ui-tabs-more"
        aria-haspopup={phone ? "dialog" : "menu"}
        aria-expanded={moreOpen}
        hidden={!overflowing}
        data-testid="tabs-more"
        onClick={phone ? () => setMoreOpen(true) : undefined}
      >
        <span>{moreLabel}</span>
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
    );

    const listLabel = typeof props["aria-label"] === "string" ? props["aria-label"] : moreLabel;

    return (
      <TabsListContext.Provider value={{ ...layout, entries }}>
        <div
          ref={shellRef}
          className={cn("ui-tabs", className)}
          data-variant={variant}
          data-overflowing={overflowing ? "true" : undefined}
          data-sticky={(sticky ?? !insidePanel) ? "true" : undefined}
          style={style}
        >
          <div ref={trackRef} className="ui-tabs-track">
            <span ref={indicatorRef} className="ui-tabs-indicator" aria-hidden="true" />
            <div
              ref={setListRef}
              role="tablist"
              data-responsive-tabs="true"
              data-variant={variant}
              aria-orientation="horizontal"
              className="ui-tabs-list"
              onKeyDown={handleKeyDown}
              onFocusCapture={(event) => {
                onFocusCapture?.(event);
                if (event.defaultPrevented) return;
                const focused = (event.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
                if (focused && event.currentTarget.contains(focused)) scrollSelectedTabIntoView(focused);
              }}
              {...props}
            >
              {children}
            </div>
            {phone ? (
              <>
                {moreButton}
                <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
                  <SheetContent side="bottom" className="ui-tabs-sheet rounded-t-2xl">
                    <SheetHeader>
                      <SheetTitle>{listLabel}</SheetTitle>
                    </SheetHeader>
                    <div className="grid gap-1" role="list">
                      {moreItems().map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          role="listitem"
                          disabled={item.disabled}
                          aria-current={item.selected ? "true" : undefined}
                          className="ui-tabs-sheet-item"
                          onClick={() => choose(item.node)}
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
              <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
                <DropdownMenuTrigger asChild>{moreButton}</DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-52">
                  {moreItems().map((item) => (
                    <DropdownMenuItem
                      key={item.key}
                      disabled={item.disabled}
                      className="ui-tabs-menu-item"
                      data-selected={item.selected ? "true" : undefined}
                      onSelect={() => choose(item.node)}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2">{item.content}</span>
                      {item.selected ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </TabsListContext.Provider>
    );
  }
);
TabsList.displayName = "TabsList";

const triggerClasses =
  "ui-tab focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

/** Scroll both levels when a strip lives inside the shared swipe container.
 * A nested, width-constrained list may scroll internally as well as its parent.
 * Use physical geometry so LTR and RTL browsers handle scrollLeft consistently.
 */
function scrollSelectedTabIntoView(node: HTMLElement | null) {
  const list = node?.closest<HTMLElement>('[role="tablist"]');
  if (!node || !list) return;

  const outer = list.closest<HTMLElement>(".erp-mobile-scroll-tabs");
  const scrollables = outer && outer !== list ? [list, outer] : [list];

  for (const scroller of scrollables) {
    if (scroller.scrollWidth <= scroller.clientWidth + 1) continue;
    const view = scroller.getBoundingClientRect();
    const tab = node.getBoundingClientRect();
    // Keep the selected label beyond the 2.5rem overflow fade when there are
    // tabs on either side. At a hard scroll boundary, the scroll is clamped.
    const gap = Math.min(40, scroller.clientWidth / 8);
    if (tab.left < view.left + gap) {
      scroller.scrollLeft -= view.left + gap - tab.left;
    } else if (tab.right > view.right - gap) {
      scroller.scrollLeft += tab.right - view.right + gap;
    }
  }
}

/** Reposition the active tab when zoom, container width, or its text changes.
 * Bars managed by TabsList no longer scroll ("More" holds what does not fit); this stays for
 * bespoke tabs (e.g. the editable Status Builder pages) inside their own scrolling strip.
 */
function useActiveTabVisibility(ref: React.RefObject<HTMLElement | null>, active: boolean) {
  React.useEffect(() => {
    const node = ref.current;
    if (!active || !node) return;

    const list = node.closest<HTMLElement>('[role="tablist"]');
    const outer = list?.closest<HTMLElement>(".erp-mobile-scroll-tabs");
    const update = () => scrollSelectedTabIntoView(node);
    update();

    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const observed = [node, list, outer].filter((item): item is HTMLElement => item != null);
    observed.forEach((item) => resize?.observe(item));
    // Mobile browsers fire height-only resizes while their toolbars collapse during
    // vertical page scrolling; only a width change (rotation, zoom) can hide the tab.
    let lastWidth = window.innerWidth;
    const onWindowResize = () => {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      update();
    };
    window.addEventListener("resize", onWindowResize, { passive: true });
    return () => {
      resize?.disconnect();
      window.removeEventListener("resize", onWindowResize);
    };
  }, [active, ref]);
}

function useMergedButtonRef(ref: React.ForwardedRef<HTMLButtonElement>) {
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

const TabsTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { value: string }
>(({ className, value, onClick, children, disabled, ...props }, ref) => {
  const ctx = React.useContext(TabsContext);
  const active = ctx.value === value;
  const [localRef, setRef] = useMergedButtonRef(ref);
  const entry = useTabEntry(localRef, children, Boolean(disabled));

  useActiveTabVisibility(localRef, active);

  return (
    <button
      ref={setRef}
      type="button"
      role="tab"
      aria-selected={active}
      // Inactive panels are unmounted, so only the selected tab can reference one.
      aria-controls={active ? `${ctx.id}-panel-${value}` : undefined}
      id={`${ctx.id}-tab-${value}`}
      tabIndex={active ? 0 : -1}
      disabled={disabled}
      data-state={active ? "active" : "inactive"}
      data-tab-key={entry.key}
      data-overflow={entry.overflowHidden ? "hidden" : undefined}
      data-promoted={entry.promoted ? "true" : undefined}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) ctx.onValueChange(value);
      }}
      className={cn(triggerClasses, className)}
      {...props}
    >
      {children}
    </button>
  );
});
TabsTrigger.displayName = "TabsTrigger";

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

export { Tabs, TabsList, TabsTrigger, TabsContent, PillTabButton, useActiveTabVisibility };
