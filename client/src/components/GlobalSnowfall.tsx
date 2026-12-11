/**
 * Phase 2: globally mounted, non-interactive Christmas snowfall.
 *
 * One canvas avoids dozens of DOM nodes, CSS animations and re-mounts on
 * ordinary page navigation. It is intentionally separate from login (Phase 4).
 */
import { useEffect, useRef } from "react";
import { useSeasonalMotionRestricted } from "@/hooks/useSeasonalMotionRestricted";
import { useTheme } from "@/components/ThemeProvider";
import { SnowfallAnimation, type SnowfallIntensity } from "./snowfallAnimation";

export { snowfallParticleCount } from "./snowfallAnimation";

function SnowfallCanvas({ intensity }: { intensity: SnowfallIntensity }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !context) return;

    const animation = new SnowfallAnimation(canvas, context, theme === "dark" ? "#e9f6ff" : "#578bac", intensity);
    animation.start();
    return () => animation.destroy();
  }, [theme, intensity]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="global-christmas-snowfall"
      data-global-snowfall="true"
      aria-hidden="true"
      role="presentation"
      className="pointer-events-none fixed inset-0 z-[35] block select-none print:hidden"
      style={{ pointerEvents: "none" }}
    />
  );
}

/**
 * Only render after the global setting is explicitly ON.
 * Reduced-motion users never start the canvas animation.
 */
export function GlobalSnowfall({
  enabled,
  intensity = "balanced",
}: {
  enabled: boolean;
  intensity?: "subtle" | "balanced" | "full";
}) {
  const motionRestricted = useSeasonalMotionRestricted();
  if (!enabled || motionRestricted) return null;
  return <SnowfallCanvas intensity={intensity} />;
}
