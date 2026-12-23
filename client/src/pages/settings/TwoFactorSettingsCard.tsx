import { useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { usePasswordConfirmedAction } from "@/hooks/use-password-confirmed-action";
import { useToast } from "@/hooks/use-toast";
import { translateTwoFactorSettings, type TwoFactorSettingsTextKey } from "@/i18n/twoFactorSettingsTranslations";
import { voidAsync } from "@/lib/voidAsync";
import { useQrImage } from "@/pages/LoginTwoFactorDialogState";
import {
  useTwoFactorSettings,
  type TwoFactorSettingsState,
  type TwoFactorSetupDetails,
  type TwoFactorStatus,
} from "./useTwoFactorSettings";

type Translate = (key: TwoFactorSettingsTextKey, values?: Record<string, string | number>) => string;

/** Settings -> My Settings: set up, refresh recovery codes for, or turn off the account's authenticator app. */
export function TwoFactorSettingsCard() {
  const language = useApplicationLanguageCode();
  const t: Translate = (key, values) => translateTwoFactorSettings(key, language, values);
  const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();
  const state = useTwoFactorSettings((retry) => requestPasswordConfirmation(retry, t("confirmPasswordAction")));
  const { status } = state;

  return (
    <Card data-testid="two-factor-settings-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck className="h-4 w-4" />
          {t("title")}
          {status && (
            <Badge variant={status.enrolled ? "default" : "secondary"} data-testid="badge-two-factor-status">
              {status.enrolled ? t("statusOn") : t("statusOff")}
            </Badge>
          )}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {status && <StatusNotes status={status} t={t} />}
        {state.message && (
          <Alert variant="destructive">
            <AlertDescription data-testid="text-two-factor-error">{t(state.message)}</AlertDescription>
          </Alert>
        )}
        <OpenPanel state={state} t={t} />
        {PasswordConfirmationDialog}
      </CardContent>
    </Card>
  );
}

function StatusNotes({ status, t }: { status: TwoFactorStatus; t: Translate }) {
  const { formatDisplayDate } = useDateFormat();
  return (
    <>
      {status.enrolled && (
        <div className="text-sm text-muted-foreground space-y-0.5" data-testid="text-two-factor-details">
          {status.enabledAt && <p>{t("enabledSince", { date: formatDisplayDate(status.enabledAt) })}</p>}
          <p>{t("codesRemaining", { count: status.recoveryCodesRemaining })}</p>
        </div>
      )}
      {!status.enrolled && status.requiredForAccount && (
        <Alert>
          <AlertDescription>{t("requiredNotice")}</AlertDescription>
        </Alert>
      )}
      {!status.signInEnforced && (
        <p className="text-xs text-muted-foreground" data-testid="text-two-factor-not-enforced">
          {t("notEnforcedNotice")}
        </p>
      )}
    </>
  );
}

/** The buttons when nothing is open, otherwise the open step or the fresh recovery codes. */
function OpenPanel({ state, t }: { state: TwoFactorSettingsState; t: Translate }) {
  const { toast } = useToast();
  if (state.panel === "idle") return <IdleActions state={state} t={t} />;
  if (state.panel === "codes") {
    const done = () => {
      state.finishCodes();
      toast({ description: t("turnedOn") });
    };
    return <RecoveryCodes codes={state.recoveryCodes} t={t} onDone={done} />;
  }
  if (state.panel === "setup") {
    if (!state.setup) return null;
    const intro = <SetupDetails setup={state.setup} t={t} />;
    return (
      <CodeStep {...{ t, intro, state }} label={t("codeLabel")} submit={t("confirm")} onSubmit={state.confirmSetup} />
    );
  }
  if (state.panel === "newCodes") {
    const intro = <p className="text-sm text-muted-foreground">{t("newCodesIntro")}</p>;
    return (
      <CodeStep {...{ t, intro, state }} label={t("codeLabel")} submit={t("makeCodes")} onSubmit={state.makeNewCodes} />
    );
  }
  const warn = state.status?.signInEnforced && state.status.requiredForAccount;
  const intro = (
    <div className="space-y-1 text-sm text-muted-foreground">
      <p>{t("removeIntro")}</p>
      {warn && <p>{t("removeRequiredWarning")}</p>}
    </div>
  );
  const remove = () => state.remove(() => toast({ description: t("turnedOff") }));
  return (
    <CodeStep
      {...{ t, intro, state }}
      label={t("codeOrRecoveryLabel")}
      submit={t("remove")}
      destructive
      onSubmit={remove}
    />
  );
}

function IdleActions({ state, t }: { state: TwoFactorSettingsState; t: Translate }) {
  if (!state.status) return null;
  if (!state.status.enrolled) {
    return (
      <Button onClick={voidAsync(state.startSetup)} disabled={state.pending} data-testid="button-two-factor-setup">
        {t("setUp")}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => state.open("newCodes")} data-testid="button-two-factor-new-codes">
        {t("newCodes")}
      </Button>
      <Button
        variant="outline"
        className="text-destructive"
        onClick={() => state.open("remove")}
        data-testid="button-two-factor-remove"
      >
        {t("remove")}
      </Button>
    </div>
  );
}

function SetupDetails({ setup, t }: { setup: TwoFactorSetupDetails; t: Translate }) {
  const qrImage = useQrImage(setup.otpauthUri);
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">{t("scanIntro")}</p>
      {qrImage && (
        <img
          src={qrImage}
          alt={t("setUp")}
          className="h-44 w-44 rounded-lg border bg-white p-1"
          data-testid="img-two-factor-settings-qr"
        />
      )}
      <p className="text-xs text-muted-foreground">{t("manualKey")}</p>
      <p className="font-mono text-sm tracking-wider break-all select-all" dir="ltr" data-testid="text-settings-secret">
        {setup.secret.replace(/(.{4})/g, "$1 ").trim()}
      </p>
    </div>
  );
}

interface CodeStepProps {
  t: Translate;
  intro: ReactNode;
  label: string;
  submit: string;
  destructive?: boolean;
  state: Pick<TwoFactorSettingsState, "code" | "setCode" | "pending" | "open">;
  onSubmit: () => Promise<void> | void;
}

function CodeStep({ t, intro, label, submit, destructive, state, onSubmit }: CodeStepProps) {
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit();
      }}
    >
      {intro}
      <div className="space-y-1.5 max-w-xs">
        <Label htmlFor="two-factor-settings-code">{label}</Label>
        <Input
          id="two-factor-settings-code"
          value={state.code}
          onChange={(event) => state.setCode(event.target.value)}
          autoComplete="one-time-code"
          inputMode={destructive ? "text" : "numeric"}
          dir="ltr"
          autoFocus
          data-testid="input-two-factor-settings-code"
        />
      </div>
      <div className="flex gap-2">
        <Button
          type="submit"
          variant={destructive ? "destructive" : "default"}
          disabled={state.pending || !state.code.trim()}
          data-testid="button-two-factor-settings-submit"
        >
          {submit}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => state.open("idle")}
          data-testid="button-two-factor-cancel"
        >
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

function RecoveryCodes({ codes, t, onDone }: { codes: string[]; t: Translate; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t("recoveryIntro")}</p>
      <ul
        className="grid grid-cols-2 gap-2 rounded-md border bg-muted/40 p-3 font-mono text-sm max-w-sm"
        dir="ltr"
        data-testid="list-settings-recovery-codes"
      >
        {codes.map((code) => (
          <li key={code} className="text-center">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button variant="outline" onClick={voidAsync(copy)} data-testid="button-settings-copy-codes">
          {copied ? t("copied") : t("copy")}
        </Button>
        <Button onClick={onDone} data-testid="button-settings-codes-done">
          {t("done")}
        </Button>
      </div>
    </div>
  );
}
