import type { Dispatch, SetStateAction } from "react";
import type { CommandResultView } from "./useRemoteMouseControlSession";
import { Loader2, LockKeyhole, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { panelsText } from "@/i18n/catalog/panels";

export function renderControlToggle(
  controlEnabled: boolean,
  stopMouse: () => Promise<void>,
  busy: boolean,
  t: (value: string) => string,
  authorizeMouse: () => Promise<void>
) {
  return controlEnabled ? (
    <Button
      size="sm"
      variant="outline"
      className="h-8 shrink-0 px-2"
      onClick={() => void stopMouse()}
      disabled={busy}
      data-testid="button-disable-remote-mouse"
    >
      {busy ? <Loader2 className="me-1 h-3 w-3 animate-spin" /> : <Square className="me-1 h-3 w-3" />}
      {t("Stop mouse")}
    </Button>
  ) : (
    <Button
      size="sm"
      className="h-8 shrink-0 px-2"
      onClick={() => void authorizeMouse()}
      disabled={busy}
      data-testid="button-enable-remote-mouse"
    >
      {busy ? <Loader2 className="me-1 h-3 w-3 animate-spin" /> : <LockKeyhole className="me-1 h-3 w-3" />}
      {t("Enable")}
    </Button>
  );
}

export function renderCommandForm(
  confirmPasswordAndAuthorizeCombined: () => Promise<void>,
  t: (value: string) => string,
  password: string,
  setPassword: Dispatch<SetStateAction<string>>,
  busy: boolean
) {
  return (
    <form
      className="space-y-2 border-t border-border pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        void confirmPasswordAndAuthorizeCombined();
      }}
    >
      <p className="text-xs text-foreground">
        {t("Confirm your password to enable mouse control for up to 5 minutes.")}
      </p>
      <div className="flex gap-2">
        <Input
          autoFocus
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={t("Password")}
          className="h-9 border-border bg-background text-foreground"
          data-testid="input-remote-mouse-password"
        />
        <Button type="submit" size="sm" className="h-9" disabled={!password || busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t("Confirm")}
        </Button>
      </div>
    </form>
  );
}

export function resolveControlStatus(lastResult: CommandResultView | null, t: (value: string) => string) {
  const statusLabel = lastResult
    ? t(
        lastResult.status === "executed"
          ? panelsText("panels.executed")
          : lastResult.status === "blocked"
            ? panelsText("panels.blocked")
            : panelsText("panels.ignored")
      )
    : null;
  return statusLabel;
}
