// Extracted from ./RemoteKeyboardControllerOverlayView.tsx
import { Keyboard, Loader2, LockKeyhole, MousePointer2, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RemoteControllerSessionView } from "@/components/RemoteControllerSessionContextHelpers";

export function RemoteKeyboardControllerOverlaySection2({
  keyboardActive,
  t,
  session,
  mouseActive,
  busy,
  stopKeyboard,
  enableKeyboard,
}: {
  keyboardActive: boolean;
  t: (value: string) => string;
  session: RemoteControllerSessionView;
  mouseActive: boolean;
  busy: boolean;
  stopKeyboard: () => Promise<void>;
  enableKeyboard: () => Promise<void>;
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="rounded-md bg-primary/10 p-1.5 text-primary">
        {keyboardActive ? <Keyboard className="h-4 w-4" /> : <MousePointer2 className="h-4 w-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {t("Keyboard control")} · {session.targetUsername}
        </p>
        <p className="text-xs text-muted-foreground">
          {mouseActive
            ? t("Only safe search, filter and explicitly approved fields can be edited.")
            : t("Mouse control required")}
        </p>
      </div>
      {keyboardActive ? (
        <Button
          size="sm"
          variant="outline"
          className="h-8 shrink-0 px-2"
          disabled={busy}
          onClick={() => void stopKeyboard()}
          data-testid="button-disable-remote-keyboard"
        >
          {busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Square className="mr-1 h-3 w-3" />}
          {t("Stop keyboard")}
        </Button>
      ) : (
        <Button
          size="sm"
          className="h-8 shrink-0 px-2"
          disabled={!mouseActive || busy}
          onClick={() => void enableKeyboard()}
          data-testid="button-enable-remote-keyboard"
        >
          {busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <LockKeyhole className="mr-1 h-3 w-3" />}
          {t("Enable keyboard")}
        </Button>
      )}
    </div>
  );
}
