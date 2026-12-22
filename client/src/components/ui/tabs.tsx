import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import {
  EMPTY_LAYOUT,
  InsideTabPanelContext,
  TabsContext,
  TabsListContext,
  useIsomorphicLayoutEffect,
  type OverflowLayout,
  type TabEntry,
} from "@/components/ui/tabs-context";
import {
  computeOverflow,
  placeIndicatorAndMarkSingleTab,
  sameLayout,
  scrollSelectedTabIntoView,
  useActiveTabVisibility,
} from "@/components/ui/tabs-geometry";
import { TabsMoreMenu, type TabsMoreItem } from "@/components/ui/tabs-more-menu";
import {
  PillTabButton,
  Tabs,
  TabsContent,
  triggerClasses,
  useMergedButtonRef,
  useTabEntry,
} from "@/components/ui/tabs-triggers";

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
      placeIndicatorAndMarkSingleTab(shell, track, list, indicatorRef.current);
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
    const moreItems = (): TabsMoreItem[] => {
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
            <TabsMoreMenu
              phone={phone}
              open={moreOpen}
              onOpenChange={setMoreOpen}
              moreButton={moreButton}
              listLabel={listLabel}
              items={moreItems}
              onChoose={choose}
            />
          </div>
        </div>
      </TabsListContext.Provider>
    );
  }
);
TabsList.displayName = "TabsList";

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

export { Tabs, TabsList, TabsTrigger, TabsContent, PillTabButton, useActiveTabVisibility };
