import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Clock, Eye } from "lucide-react";
import { formatScreenFeedDelay } from "./screen-feed-viewer-layout";
import { useWatchUserDialogModel } from "./WatchUserDialogModel";
import { WatchUserDialogSection1 } from "./WatchUserDialogSection1";
import { WatchUserDialogSection2 } from "./WatchUserDialogSection2";
export type { ScreenFeedCursor, ScreenFrame } from "./WatchUserDialogSection2";
import { WatchUserDialogSection3 } from "./WatchUserDialogSection3";
export { getPageLabel } from "./WatchUserDialogSection3";

export interface ActivityEvent {
  id: string | number;
  route: string;
  occurredAt: string;
}

interface GroupedActivityEvent extends ActivityEvent {
  count: number;
  firstOccurredAt: string;
}

export type DisplayMode = "fit" | "actual";
export type RecoveryState = "live" | "delayed" | "recovering" | "fallback" | "waiting";

export function formatBytes(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function groupConsecutiveActivity(activity: ActivityEvent[]): GroupedActivityEvent[] {
  const grouped: GroupedActivityEvent[] = [];
  for (const event of activity) {
    const previous = grouped[grouped.length - 1];
    if (previous && previous.route === event.route) {
      previous.count += 1;
      previous.firstOccurredAt = event.occurredAt;
      continue;
    }
    grouped.push({ ...event, count: 1, firstOccurredAt: event.occurredAt });
  }
  return grouped;
}

export function WatchUserDialog({
  userId,
  username,
  onClose,
}: {
  userId: string;
  username: string;
  onClose: () => void;
}) {
  const m = useWatchUserDialogModel({ userId });
  // Local aliases keep TypeScript's narrowing of screenFrame through hasScreen.
  const { screenFrame } = m;
  const hasScreen = !!screenFrame?.dataUrl;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="fixed! inset-0! left-0! top-0! translate-x-0! translate-y-0! max-w-none! w-screen! h-screen! rounded-none! p-0 overflow-hidden flex flex-col"
        data-testid="dialog-watch-user"
        data-watched-user-id={String(userId)}
        data-screenfeed-ignore="true"
      >
        <WatchUserDialogSection1 m={m} username={username} hasScreen={hasScreen} />

        {(m.streamError || m.frameMetadata.failureReason || m.isFallback) && (
          <div
            className={`px-4 py-2 border-b text-xs flex items-start gap-2 ${m.isFallback ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {m.isFallback
                  ? "Full page capture failed; a simplified fallback is shown."
                  : "The viewer is recovering the live connection."}
              </p>
              <p className="opacity-90 wrap-break-word">
                {m.frameMetadata.failureReason || m.streamError || "Waiting for the next full frame."}
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-1 min-h-0 overflow-hidden">
          <div ref={m.viewerSurfaceRef} className="flex-1 min-w-0 flex flex-col overflow-hidden bg-black">
            <div
              ref={m.frameViewportRef}
              className={`flex-1 min-h-0 ${m.displayMode === "fit" ? "overflow-hidden flex items-center justify-center" : "overflow-auto flex items-start justify-start"}`}
              data-testid="screen-feed-viewport"
            >
              {hasScreen ? (
                <WatchUserDialogSection2 m={m} screenFrame={screenFrame} />
              ) : (
                <div className="flex flex-col items-center gap-2 text-muted-foreground m-auto">
                  <Clock className="h-10 w-10 opacity-30" />
                  <p className="text-sm">Waiting for first frame…</p>
                  <p className="text-xs">Live delivery starts as soon as the employee browser responds.</p>
                  {m.tick - m.watchStartRef.current > 10000 && (
                    <Button size="sm" variant="outline" onClick={() => void m.requestFreshFrame()}>
                      Reconnect viewer
                    </Button>
                  )}
                </div>
              )}
            </div>

            <div className="border-t px-3 py-1.5 shrink-0 bg-background/95 text-xs text-muted-foreground">
              <div className="flex items-center gap-x-4 gap-y-1 flex-wrap">
                <span className="font-medium text-foreground">{m.stateLabel}</span>
                <span>Frame age: {Number.isFinite(m.frameAgeMs) ? formatScreenFeedDelay(m.frameAgeMs) : "—"}</span>
                <span>Delivery: {formatScreenFeedDelay(m.transportDelayMs)}</span>
                <span>Capture: {m.frameMetadata.resolution}</span>
                <span>Viewport: {m.frameMetadata.viewport}</span>
                <span>Zoom: {m.frameMetadata.zoom}</span>
                <span>DPR: {m.frameMetadata.dpr}</span>
                <span>Scroll: {m.frameMetadata.scroll}</span>
                <span>Frame: {m.frameMetadata.size}</span>
                <span>Render: {m.frameMetadata.captureTime}</span>
                <span>Source: {m.frameMetadata.source}</span>
              </div>
            </div>

            {m.clicks.length > 0 && (
              <div className="border-t px-3 py-1.5 shrink-0 bg-background/80 backdrop-blur-xs">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="text-xs text-muted-foreground font-medium uppercase tracking-wide flex items-center gap-1 shrink-0">
                    <Eye className="h-3 w-3" /> Clicks
                  </span>
                  {[...m.clicks]
                    .reverse()
                    .slice(0, 6)
                    .map((click, index) => (
                      <div
                        key={`${click.ts}-${index}`}
                        className="flex items-center gap-1 text-xs text-muted-foreground"
                      >
                        <span className="truncate max-w-[160px]">{click.label || "—"}</span>
                        <span className="text-muted-foreground/50 shrink-0">
                          {new Date(click.ts).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          <WatchUserDialogSection3 m={m} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
