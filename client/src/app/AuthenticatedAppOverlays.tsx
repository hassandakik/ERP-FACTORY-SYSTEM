import { createPortal } from "react-dom";
import { Suspense, useEffect, useState } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { FactoryLanOriginBadge } from "@/components/FactoryLanOriginBadge";
import { GlobalSnowfall } from "@/components/GlobalSnowfall";
import { GlobalSeasonalDecorations } from "@/components/GlobalSeasonalDecorations";
import { useChristmasMode, defaultChristmasVisuals } from "@/hooks/useChristmasMode";
import { ChristmasLoginEntrance } from "@/components/ChristmasLoginEntrance";
import { ChristmasSleighFlyover } from "@/components/ChristmasSleighFlyover";
import { ChristmasVisualExtras } from "@/components/ChristmasVisualExtras";
import { useSeasonalCameraActivity } from "@/lib/seasonalCameraActivity";

const TOP_BAR_SELECTOR = '[data-slot="app-top-bar"], [data-slot="pos-top-bar"]';

function useVisibleTopBar(active: boolean) {
  const [header, setHeader] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!active) {
      setHeader(null);
      return;
    }
    const find = () => {
      const next =
        Array.from(document.querySelectorAll<HTMLElement>(TOP_BAR_SELECTOR)).find((node) => {
          const rect = node.getBoundingClientRect();
          return rect.width > 120 && rect.height > 24;
        }) ?? null;
      setHeader((previous) => (previous === next ? previous : next));
    };
    find();
    const timer = window.setInterval(find, 1600);
    return () => window.clearInterval(timer);
  }, [active]);
  return header;
}

const RemoteSupportRuntime = lazy(() =>
  import("@/components/RemoteSupportRuntime").then((module) => ({
    default: module.RemoteSupportRuntime,
  }))
);

function useDeferredRemoteSupport() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let timer: number | null = null;
    let idleCallback: number | null = null;

    if (typeof window.requestIdleCallback === "function") {
      idleCallback = window.requestIdleCallback(() => setReady(true), { timeout: 1800 });
    } else {
      timer = window.setTimeout(() => setReady(true), 400);
    }

    return () => {
      if (idleCallback !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleCallback);
      }
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  return ready;
}

/**
 * Global overlays rendered above every workspace shell.
 * Language selection is managed by the profile menu, without a blocking
 * first-login onboarding dialog. Remote support remains deferred.
 */
export function AuthenticatedAppOverlays() {
  const remoteSupportReady = useDeferredRemoteSupport();
  const { settingQuery } = useChristmasMode(true);
  const christmasModeEnabled = settingQuery.data?.enabled === true;
  const visuals = settingQuery.data?.visuals ?? defaultChristmasVisuals;
  const cameraActive = useSeasonalCameraActivity();
  const header = useVisibleTopBar(christmasModeEnabled);
  const allowSeasonalAnimations = christmasModeEnabled && !cameraActive;

  return (
    <>
      <FactoryLanOriginBadge />
      {christmasModeEnabled &&
        header &&
        createPortal(
          <div className="christmas-sky">
            <GlobalSeasonalDecorations
              enabled={christmasModeEnabled}
              garlands={visuals.effects.garlands}
              snowCaps={visuals.effects.snowfall}
              intensity={visuals.intensity}
            />
            <GlobalSnowfall
              enabled={allowSeasonalAnimations && visuals.effects.snowfall}
              intensity={visuals.intensity}
            />
            <ChristmasSleighFlyover enabled={allowSeasonalAnimations && visuals.effects.santa} />
            <ChristmasVisualExtras
              enabled={christmasModeEnabled}
              countdown={visuals.effects.countdown}
              gifts={allowSeasonalAnimations && visuals.effects.gifts}
              ambient={visuals.effects.ambient}
              intensity={visuals.intensity}
            />
          </div>,
          header
        )}
      <ChristmasLoginEntrance enabled={allowSeasonalAnimations} queryStatus={settingQuery.status} />
      <Suspense fallback={null}>{remoteSupportReady ? <RemoteSupportRuntime /> : null}</Suspense>
    </>
  );
}
