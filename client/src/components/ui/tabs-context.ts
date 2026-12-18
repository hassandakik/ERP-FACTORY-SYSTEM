import * as React from "react";

/* Shared contexts and types for the tab bar (see tabs.tsx). */

export type TabsContextValue = {
  id: string;
  value: string | undefined;
  onValueChange: (value: string) => void;
};

export const TabsContext = React.createContext<TabsContextValue>({
  id: "tabs",
  value: undefined,
  onValueChange: () => {
    // Default before a Tabs provider mounts: there is no tab state to change.
  },
});

/** True inside a TabsContent, so nested bars do not also stick to the top. */
export const InsideTabPanelContext = React.createContext(false);

export type TabEntry = {
  node: HTMLButtonElement | null;
  content: React.ReactNode;
  disabled: boolean;
};

export type OverflowLayout = {
  /** Tab keys moved behind "More". */
  hidden: readonly string[];
  /** The selected tab, when it only fits by taking the slot next to "More". */
  promoted: string | null;
};

export type TabsListContextValue = OverflowLayout & {
  entries: React.MutableRefObject<Map<string, TabEntry>>;
};

export const EMPTY_LAYOUT: OverflowLayout = { hidden: [], promoted: null };

export const TabsListContext = React.createContext<TabsListContextValue | null>(null);

export const useIsomorphicLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;
