// Extracted from ./RemoteKeyboardControllerOverlayView.tsx
import { Input } from "@/components/ui/input";
import { ALLOWED_SPECIAL_KEYS, type KeyboardPayload } from "./getKeyboardErrorForReason";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function RemoteKeyboardControllerOverlaySection1({
  t,
  captureRef,
  isComposingRef,
  queueText,
  keyboardActive,
  setError,
  flushTextBuffer,
  enqueueCommand,
}: {
  t: (value: string) => string;
  captureRef: RefObject<HTMLInputElement | null>;
  isComposingRef: RefObject<boolean>;
  queueText: (text: string) => void;
  keyboardActive: true;
  setError: Dispatch<SetStateAction<string | null>>;
  flushTextBuffer: () => void;
  enqueueCommand: (payload: KeyboardPayload) => void;
}) {
  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      <p className="text-xs font-medium">{t("Click a safe field in the watched screen, then type here.")}</p>
      <Input
        ref={captureRef}
        value=""
        inputMode="text"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={t("Type remote text here")}
        className="h-9"
        data-testid="input-remote-keyboard-capture"
        onPaste={(event) => event.preventDefault()}
        onCopy={(event) => event.preventDefault()}
        onCut={(event) => event.preventDefault()}
        onCompositionStart={() => {
          isComposingRef.current = true;
        }}
        onCompositionEnd={(event) => {
          isComposingRef.current = false;
          const data = event.data ?? event.currentTarget.value ?? "";
          event.currentTarget.value = "";
          if (data) queueText(data);
        }}
        onInput={(event) => {
          if (isComposingRef.current) return;
          const input = event.currentTarget as HTMLInputElement;
          const value = input.value;
          if (value) {
            input.value = "";
            queueText(value);
          }
        }}
        onBlur={() => {
          if (keyboardActive) window.setTimeout(() => captureRef.current?.focus({ preventScroll: true }), 0);
        }}
        onFocus={() => setError(null)}
        onKeyDown={(event) => {
          if (isComposingRef.current) return;
          if (event.ctrlKey || event.metaKey || event.altKey) {
            event.preventDefault();
            setError(t("Clipboard shortcuts and paste are blocked."));
            return;
          }
          const special = ALLOWED_SPECIAL_KEYS.get(event.key);
          if (special) {
            event.preventDefault();
            flushTextBuffer();
            enqueueCommand({ type: "key", key: special, shiftKey: event.shiftKey });
            return;
          }
          if (Array.from(event.key).length === 1) {
            event.preventDefault();
            queueText(event.key);
          } else if (event.key === "Unidentified") event.preventDefault();
        }}
      />
      <p className="text-[11px] text-muted-foreground">{t("Clipboard shortcuts and paste are blocked.")}</p>
    </div>
  );
}
