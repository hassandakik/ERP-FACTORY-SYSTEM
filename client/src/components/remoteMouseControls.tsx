import type { Dispatch, SetStateAction } from "react";
import type { CommandResultView } from "./useRemoteMouseControlSession";
import { LockKeyhole, Square } from "lucide-react";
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
      className="shrink-0 px-2"
      onClick={() => void stopMouse()}
      isLoading={busy && t("Stop mouse")}
      data-testid="button-disable-remote-mouse"
    >
      <Square className="me-1 h-3 w-3" />
      {t("Stop mouse")}
    </Button>
  ) : (
    <Button
      size="sm"
      className="shrink-0 px-2"
      onClick={() => void authorizeMouse()}
      isLoading={busy && t("Enable")}
      data-testid="button-enable-remote-mouse"
    >
      <LockKeyhole className="me-1 h-3 w-3" />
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
        <Button type="submit" disabled={!password} isLoading={busy && t("Confirm")}>
          {t("Confirm")}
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
