// Extracted from ./RemoteKeyboardControllerOverlayView.tsx
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { translateRemoteSupportPhase5Text } from "@/i18n/remoteSupportPhase5Translations";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function RemoteKeyboardControllerOverlaySection3({
  confirmPasswordAndEnable,
  t,
  password,
  setPassword,
  language,
  busy,
}: {
  confirmPasswordAndEnable: () => Promise<void>;
  t: (value: string) => string;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
  language: "en" | "ar" | "fr";
  busy: boolean;
}) {
  return (
    <form
      className="mt-3 space-y-2 border-t pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        void confirmPasswordAndEnable();
      }}
    >
      <p className="text-xs font-medium">
        {t("Confirm your password to enable keyboard control for up to 5 minutes.")}
      </p>
      <div className="flex gap-2">
        <Input
          autoFocus
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={translateRemoteSupportPhase5Text("Password", language)}
          className="h-9"
          data-testid="input-remote-keyboard-password"
        />
        <Button type="submit" size="sm" className="h-9" disabled={!password || busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : translateRemoteSupportPhase5Text("Confirm", language)}
        </Button>
      </div>
    </form>
  );
}
