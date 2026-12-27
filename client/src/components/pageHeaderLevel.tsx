import { createContext, type ReactNode } from "react";

/** Heading element PageHeader uses for its title: `h1`, or `h2` inside a hub that has its own title. */
export const PageHeadingContext = createContext<"h1" | "h2">("h1");

/** Wrap a hub's tab content, so the page keeps one main heading: the hub's. */
export function HubSectionHeadings({ children }: { children: ReactNode }) {
  return <PageHeadingContext value="h2">{children}</PageHeadingContext>;
}
