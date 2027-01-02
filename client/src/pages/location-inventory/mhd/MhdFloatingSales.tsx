import { StopRowActivation } from "@/components/StopRowActivation";
import { panelChanged, panelLoaded } from "./mhdAccountSync";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GripHorizontal, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { SalesPanel, type Comparison } from "./MhdSales";

type Point = { x: number; y: number };
const origin = { x: 12, y: 84 };
function readPosition(key: string): Point {
  try {
    const p = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) return p;
  } catch {
    /* Storage may be disabled. */
  }
  return origin;
}

export function MhdFloatingSales({
  storageKey,
  ...props
}: {
  storageKey: string;
  view: Comparison;
  name: string;
  id: number;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<(Point & { id: number }) | null>(null);
  const [point, setPoint] = useState(() => readPosition(storageKey));
  function clamp(p: Point) {
    const el = panel.current;
    if (!el) return p;
    return {
      x: Math.max(6, Math.min(p.x, window.innerWidth - el.offsetWidth - 6)),
      y: Math.max(6, Math.min(p.y, window.innerHeight - el.offsetHeight - 6)),
    };
  }
  useLayoutEffect(() => {
    const fit = () => {
      if (!drag.current) setPoint(clamp(readPosition(storageKey)));
    };
    fit();
    window.addEventListener("resize", fit);
    window.addEventListener(panelLoaded, fit);
    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener(panelLoaded, fit);
    };
  }, [storageKey]);
  function save(p: Point | null) {
    setPoint(p ?? clamp(origin));
    try {
      if (p) localStorage.setItem(storageKey, JSON.stringify(p));
      else localStorage.removeItem(storageKey);
      localStorage.setItem(storageKey + ":pending", crypto.randomUUID());
      window.dispatchEvent(new Event(panelChanged));
    } catch {
      /* Keep the panel usable even when persistence is blocked. */
    }
  }
  return createPortal(
    <StopRowActivation>
      <div
        ref={panel}
        role="dialog"
        aria-label={t("location-inventory.nameSales", { name: props.name })}
        style={{ left: point.x, top: point.y }}
        className="fixed z-50 w-[460px] max-w-[calc(100vw-12px)] max-h-[calc(100dvh-12px)] overflow-auto rounded-lg border bg-popover text-popover-foreground shadow-lg text-xs"
        onMouseDown={(e) => e.preventDefault()}
      >
        <div className="sticky top-0 flex items-center bg-muted">
          <div
            title={t("location-inventory.movePanel")}
            className="flex flex-1 justify-center touch-none select-none cursor-grab active:cursor-grabbing py-2"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, x: e.clientX - point.x, y: e.clientY - point.y };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d && d.id === e.pointerId) setPoint(clamp({ x: e.clientX - d.x, y: e.clientY - d.y }));
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              if (d && d.id === e.pointerId) save(clamp({ x: e.clientX - d.x, y: e.clientY - d.y }));
              drag.current = null;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <GripHorizontal className="size-4" />
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            title={t("location-inventory.resetPanel")}
            aria-label={t("location-inventory.resetPanel")}
            onClick={() => save(null)}
          >
            <RotateCcw className="size-4" />
          </Button>
        </div>
        <div className="p-3">
          <SalesPanel {...props} />
        </div>
      </div>
    </StopRowActivation>,
    document.body
  );
}
