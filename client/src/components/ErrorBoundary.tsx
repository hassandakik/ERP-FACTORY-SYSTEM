import { requestSystemBack } from "@/lib/system-back";
import { Component, ReactNode } from "react";
import { isNewerBuildSeen } from "@/lib/newerBuild";
import { isChunkLoadError } from "@/lib/chunkLoadError";
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import { AlertTriangle, RefreshCw, WifiOff } from "lucide-react";
import { clientLog } from "@/lib/clientLog";
import { ShellMessage } from "@/i18n/catalog/shell";

interface Props {
  children: ReactNode;
  resetKey?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  lastResetKey?: string;
  isChunkError: boolean;
}

function chunkErrorText(): [title: string, detail: string] {
  if (import.meta.env.DEV) {
    return ["Page needs a reload", "The dev server restarted. Click below to reload this page."];
  }
  if (isNewerBuildSeen()) {
    return ["New version available", "The app was updated. Click below to reload and get the latest version."];
  }
  return ["This page did not load", "Check your connection, then click below to try again."];
}

// Hard navigation — forces the browser to re-fetch HTML + new chunk URLs.
function hardNavigate(path: string) {
  window.location.href = path + (path.includes("?") ? "&" : "?") + "_r=" + Date.now();
}

function goBack() {
  if (!requestSystemBack()) window.history.back();
}

function clearRetries(path: string) {
  try {
    sessionStorage.removeItem("chunkRetry:" + path);
  } catch {
    /* ignore */
  }
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      lastResetKey: props.resetKey,
      isChunkError: false,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    const isChunk = isChunkLoadError(error);
    let normalized: Error;
    if (error instanceof Error) {
      normalized = error;
    } else {
      const errorLike = error && typeof error === "object" ? (error as { message?: unknown; stack?: unknown }) : null;
      const message = typeof errorLike?.message === "string" ? errorLike.message : "";
      const stackFirstLine = typeof errorLike?.stack === "string" ? (errorLike.stack.split("\n")[0] ?? "") : "";
      normalized = new Error(message || stackFirstLine || String(error) || "Unknown error");
    }
    return { hasError: true, error: normalized, isChunkError: isChunk };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.lastResetKey) {
      return {
        hasError: false,
        error: null,
        lastResetKey: props.resetKey,
        isChunkError: false,
      };
    }
    return null;
  }

  componentDidCatch(error: unknown, info: { componentStack: string }) {
    clientLog.error("[ErrorBoundary] Uncaught error:", error, info.componentStack);

    if (isChunkLoadError(error)) {
      // In development, Vite HMR handles reconnection — never auto-reload here.
      // Auto-reloading fights Vite's own recovery and creates a loop on every
      // dev server restart.
      if (import.meta.env.DEV) return;

      // If we're offline, the chunk simply isn't cached — reloading won't help.
      if (!navigator.onLine) return;
      // main.tsx reloads once if a deploy replaced this build; otherwise the
      // reload button below stays on screen.
      window.dispatchEvent(new CustomEvent("erp:asset-load-failed"));
      return;
    }
  }

  handleReload = () => {
    clearRetries(window.location.pathname);
    hardNavigate(window.location.pathname);
  };

  handleReset = () => {
    this.setState({ hasError: false, error: null, isChunkError: false });
  };

  render() {
    if (this.state.hasError) {
      const isChunk = this.state.isChunkError || isChunkLoadError(this.state.error);

      if (isChunk) {
        // When offline, the chunk simply isn't cached yet — reload won't help.
        const isOffline = !navigator.onLine;
        if (isOffline) {
          return (
            <div className="flex flex-col items-center justify-center h-full min-h-[40vh] gap-4 p-6 text-center">
              <WifiOff className="h-10 w-10 text-muted-foreground" />
              <div>
                <p className="font-semibold text-lg">
                  <ShellMessage k="shell.pageNotAvailable" />
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  <ShellMessage k="shell.pageHasntCachedYet" />
                </p>
              </div>
              <Button variant="outline" onClick={goBack} data-testid="button-go-back-offline">
                <ShellMessage k="shell.goBack" />
              </Button>
            </div>
          );
        }
        // In development the server restarts often — don't alarm the user with
        // "New version available". Just show a quiet reload prompt.
        const [chunkTitle, chunkDetail] = chunkErrorText();
        return (
          <div className="flex flex-col items-center justify-center h-full min-h-[40vh] gap-4 p-6 text-center">
            <RefreshCw className="h-10 w-10 text-muted-foreground" />
            <div>
              <p className="font-semibold text-lg">{chunkTitle}</p>
              <p className="text-sm text-muted-foreground mt-1">{chunkDetail}</p>
            </div>
            <Button onClick={this.handleReload} data-testid="button-reload-chunk">
              <ShellMessage k="shell.reloadPage" />
            </Button>
          </div>
        );
      }

      return (
        <div className="flex flex-col items-center justify-center h-full min-h-[40vh] gap-4 p-6 text-center">
          <AlertTriangle className="h-10 w-10 text-destructive" />
          <div>
            <p className="font-semibold text-lg">
              <ShellMessage k="shell.somethingWentWrong" />
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {this.state.error?.message || <ShellMessage k="shell.unexpectedError" />}
              <ErrorHelpButton />
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={this.handleReset} data-testid="button-try-again">
              <ShellMessage k="shell.tryAgain" />
            </Button>
            <Button variant="ghost" onClick={goBack} data-testid="button-go-back">
              <ShellMessage k="shell.goBack" />
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
