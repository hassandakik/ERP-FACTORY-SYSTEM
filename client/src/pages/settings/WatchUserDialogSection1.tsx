// Extracted from ./WatchUserDialog.tsx
import { Button } from "@/components/ui/button";
import { Maximize2, Monitor, RefreshCw, Wifi, WifiOff, ZoomIn } from "lucide-react";
import type { useWatchUserDialogModel } from "./WatchUserDialogModel";

const qualityLabels = {
  excellent: "Excellent",
  good: "Good",
  delayed: "Delayed",
  stale: "Stale",
  waiting: "Waiting",
} as const;

export function WatchUserDialogSection1({
  m,
  username,
  hasScreen,
}: {
  m: ReturnType<typeof useWatchUserDialogModel>;
  username: string;
  hasScreen: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 border-b shrink-0 flex-wrap gap-y-1">
      <span className="flex items-center gap-1.5">
        <span
          className={`h-2.5 w-2.5 rounded-full ${m.recoveryState === "live" ? "bg-green-500" : m.recoveryState === "delayed" ? "bg-amber-500" : m.recoveryState === "fallback" ? "bg-red-500" : "bg-muted-foreground/50"}`}
        />
        <span className="text-xs font-semibold uppercase tracking-wide">{m.stateLabel}</span>
      </span>
      <span className="font-semibold text-sm">Watching: {username}</span>
      {m.presence && (
        <span className="text-sm text-muted-foreground">
          · {m.presence.companyName || "Company unavailable"} · {m.presence.role || "—"} · last seen{" "}
          {m.timeAgo(m.presence.lastSeen)}
        </span>
      )}
      <div className="ml-auto flex items-center gap-2 flex-wrap">
        <span
          className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-medium"
          data-testid="screen-feed-quality"
        >
          {m.liveConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          {qualityLabels[m.quality]}
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void m.requestFreshFrame()}
          disabled={m.refreshing || m.isFetchingFrame}
          data-testid="button-request-fresh-frame"
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${m.refreshing || m.isFetchingFrame ? "animate-spin" : ""}`} />
          Request fresh frame
        </Button>
        <Button
          size="sm"
          variant={m.displayMode === "fit" ? "default" : "outline"}
          onClick={() => m.setDisplayMode("fit")}
          data-testid="button-feed-fit"
        >
          <Monitor className="h-3.5 w-3.5 mr-1.5" /> Fit
        </Button>
        <Button
          size="sm"
          variant={m.displayMode === "actual" ? "default" : "outline"}
          onClick={() => m.setDisplayMode("actual")}
          data-testid="button-feed-actual"
        >
          <ZoomIn className="h-3.5 w-3.5 mr-1.5" /> 100%
        </Button>
        {hasScreen && (
          <Button size="sm" variant="outline" onClick={m.openNativeFullscreen} data-testid="button-fullscreen-feed">
            <Maximize2 className="h-3.5 w-3.5 mr-1.5" /> Full Screen
          </Button>
        )}
      </div>
    </div>
  );
}
