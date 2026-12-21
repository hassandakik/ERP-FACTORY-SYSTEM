import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { perfMark } from "@/lib/perfMarks";

/** Route templates only: numeric ids are replaced, so no record ids leave the page. */
export function routeLabel(path: string): string {
  return path.split("?")[0].replace(/\/\d+(?=\/|$)/g, "/:id");
}

/**
 * Records `route-settled` the first time no query is fetching after a route
 * change (performance measurement only). It reads React Query state and
 * never triggers or delays a request.
 */
export function useRouteSettledMark(): void {
  const client = useQueryClient();
  const [location] = useLocation();
  useEffect(() => {
    let done = false;
    let frame = 0;
    const label = routeLabel(location);
    const settle = () => {
      if (done || client.isFetching() > 0) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (done || client.isFetching() > 0) return;
        done = true;
        unsubscribe();
        perfMark("route-settled", label);
      });
    };
    const unsubscribe = client.getQueryCache().subscribe(settle);
    frame = requestAnimationFrame(settle);
    return () => {
      done = true;
      cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, [client, location]);
}
