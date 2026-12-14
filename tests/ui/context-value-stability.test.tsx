/**
 * App-wide providers must publish the same context value when nothing in it
 * changed. Otherwise every consumer (329 files use the company context, 74 the
 * date format) re-renders whenever the provider's parent does, and `memo()`
 * below a provider can never bail out.
 */
import { memo, useState, type ReactElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider, useTheme } from "@/components/ThemeProvider";
import { CursorNavProvider, useCursorNav } from "@/contexts/CursorNavContext";
import { DateFormatProvider, useDateFormat } from "@/contexts/DateFormatContext";
import { getQueryFn } from "@/lib/queryClient";
import { installFakeApi } from "./fakeApi";

function makeHarness(useConsumer: () => unknown, Provider: (props: { children: ReactNode }) => ReactElement) {
  const renders = { count: 0 };
  const Consumer = memo(function Consumer() {
    useConsumer();
    renders.count += 1;
    return null;
  });
  let rerenderParent: () => void = () => undefined;
  function Parent() {
    const [tick, setTick] = useState(0);
    rerenderParent = () => setTick((n) => n + 1);
    return (
      <Provider>
        <span>tick {tick}</span>
        <Consumer />
      </Provider>
    );
  }
  return { renders, Parent, rerender: () => act(() => rerenderParent()) };
}

describe("context provider value stability", () => {
  it("ThemeProvider does not re-render memoised consumers when its parent re-renders", () => {
    const h = makeHarness(useTheme, ThemeProvider);
    render(<h.Parent />);
    const before = h.renders.count;
    h.rerender();
    h.rerender();
    expect(screen.getByText("tick 2")).toBeInTheDocument();
    expect(h.renders.count).toBe(before);
  });

  it("CursorNavProvider does not re-render memoised consumers when its parent re-renders", () => {
    const h = makeHarness(useCursorNav, CursorNavProvider);
    render(<h.Parent />);
    const before = h.renders.count;
    h.rerender();
    expect(h.renders.count).toBe(before);
  });

  it("DateFormatProvider keeps its value and formatters stable across parent renders", async () => {
    const api = installFakeApi();
    api.get("/api/user-preferences", { dateFormat: "DD/MM/YYYY" });
    const client = new QueryClient({
      defaultOptions: { queries: { queryFn: getQueryFn({ on401: "throw" }), retry: false } },
    });
    const seen: Array<ReturnType<typeof useDateFormat>> = [];
    const Probe = () => {
      const value = useDateFormat();
      seen.push(value);
      return <span>{value.formatDisplayDate("2026-12-09")}</span>;
    };
    const h = makeHarness(useDateFormat, ({ children }) => (
      <DateFormatProvider>
        {children}
        <Probe />
      </DateFormatProvider>
    ));
    render(
      <QueryClientProvider client={client}>
        <h.Parent />
      </QueryClientProvider>
    );
    await waitFor(() => expect(screen.getByText("09/12/2026")).toBeInTheDocument());
    const before = h.renders.count;
    const valueBefore = seen[seen.length - 1];
    h.rerender();
    expect(h.renders.count).toBe(before);
    expect(seen[seen.length - 1]).toBe(valueBefore);
  });
});
