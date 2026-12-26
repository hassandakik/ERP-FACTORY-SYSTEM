import type { ComponentType, CSSProperties, ReactNode } from "react";
import { X } from "lucide-react";
import { BTN_BG, BTN_SHADOW, GOLD_LIGHT } from "./LoginIsPasskeySnoozed";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { loginCatalog } from "@/i18n/catalog/login";

/** The offer after sign-in to save a passkey or turn on biometrics: icon, title, explanation, confirm or not now. */
export function LoginOptInPrompt(props: {
  icon: ComponentType<{ className?: string; style?: CSSProperties }>;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: ReactNode;
  dismissLabel: ReactNode;
  confirmTestId: string;
  dismissTestId: string;
  pending?: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const { t } = useModuleTranslation(loginCatalog);
  const Icon = props.icon;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-4 pb-6 sm:pb-0"
      style={{ background: "rgba(0,0,0,0.70)", backdropFilter: "blur(8px)" }}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 space-y-5 relative"
        style={{
          background: "rgba(12,12,18,0.97)",
          border: `1px solid rgba(212,175,55,0.26)`,
          boxShadow: "0 0 0 1px rgba(212,175,55,0.06), 0 24px 64px rgba(0,0,0,0.75)",
        }}
      >
        <button
          className="absolute top-4 end-4 text-muted-foreground opacity-60 hover:opacity-100 transition-opacity"
          onClick={props.onDismiss}
          aria-label={t("login.close")}
        >
          <X className="h-4 w-4" />
        </button>
        <div className="flex flex-col items-center text-center gap-3 pt-1">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-full"
            style={{ background: "rgba(212,175,55,0.12)", border: `1px solid rgba(212,175,55,0.28)` }}
          >
            <Icon className="h-7 w-7" style={{ color: GOLD_LIGHT }} />
          </div>
          <div>
            <p className="font-bold text-base" style={{ color: "#f0e6c8" }}>
              {props.title}
            </p>
            <p className="text-xs mt-1" style={{ color: "rgba(212,175,55,0.50)" }}>
              {props.description}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <button
            onClick={props.onConfirm}
            disabled={props.pending}
            data-testid={props.confirmTestId}
            className="w-full h-11 rounded-xl font-bold text-sm text-black disabled:opacity-60"
            style={{ background: BTN_BG, boxShadow: BTN_SHADOW }}
          >
            {props.confirmLabel}
          </button>
          <button
            onClick={props.onDismiss}
            data-testid={props.dismissTestId}
            className="w-full h-10 rounded-xl font-semibold text-xs"
            style={{ color: "rgba(212,175,55,0.48)", background: "transparent" }}
          >
            {props.dismissLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
