import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { agentsText } from "@/i18n/catalog/agents";

const DEFAULT_WIDTH = 320;
const MIN_WIDTH = 240;
const MAX_WIDTH = 960;

function clampWidth(value: number, max = MAX_WIDTH) {
  return Math.round(Math.min(Math.max(MIN_WIDTH, max), Math.max(MIN_WIDTH, value)));
}

function readWidth(key: string) {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? clampWidth(value) : DEFAULT_WIDTH;
  } catch {
    return DEFAULT_WIDTH;
  }
}

/** The list width is a personal presentation preference, never a shared pin. */
export function GlobalLedgerSplitPane({
  userId,
  list,
  children,
}: {
  userId: string;
  list: ReactNode;
  children: ReactNode;
}) {
  const layout = useSplitLayout(userId);
  const { frame, width, listPane } = layout;
  return (
    <div
      ref={frame}
      className="flex h-full min-w-0 bg-background p-3 max-md:h-auto max-md:min-h-full max-md:flex-col max-md:gap-3 max-md:overflow-visible max-md:p-0"
    >
      <div
        ref={listPane}
        id="global-ledger-account-pane"
        className="flex min-w-0 shrink-0 flex-col gap-2 md:w-[var(--ledger-list-width)] md:max-w-[65%] max-md:w-full"
        style={{ "--ledger-list-width": width + "px" } as CSSProperties}
      >
        {list}
      </div>
      {renderSeparator(layout)}
      <div className="min-w-0 flex-1 overflow-y-auto max-md:w-full max-md:overflow-visible">{children}</div>
    </div>
  );
}
function useSplitLayout(userId: string) {
  const storageKey = "erp:global-ledger:width:v1:" + userId;
  const [width, setWidth] = useState(() => readWidth(storageKey));
  const frame = useRef<HTMLDivElement>(null);
  const listPane = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; x: number; width: number; direction: number } | null>(null);
  function maximum() {
    return Math.min(MAX_WIDTH, (frame.current?.clientWidth ?? MAX_WIDTH) * 0.65);
  }
  function updateWidth(value: number) {
    const next = clampWidth(value, maximum());
    setWidth(next);
    try {
      localStorage.setItem(storageKey, String(next));
    } catch {
      /* Resizing still works. */
    }
  }
  const separatorRange = {
    "aria-orientation": "vertical" as const,
    "aria-controls": "global-ledger-account-pane",
    "aria-valuemin": MIN_WIDTH,
    "aria-valuemax": MAX_WIDTH,
    "aria-valuenow": width,
  };
  return { width, frame, listPane, drag, separatorRange, maximum, updateWidth };
}
function renderSeparator({
  width,
  listPane,
  drag,
  separatorRange,
  maximum,
  updateWidth,
}: ReturnType<typeof useSplitLayout>) {
  return (
    <div
      role="separator"
      {...separatorRange}
      aria-label={agentsText("agents.resizeGlobalLedger")}
      tabIndex={0}
      title={agentsText("agents.dragResizeDouble")}
      data-testid="global-ledger-resize-handle"
      className="group hidden w-4 shrink-0 cursor-col-resize touch-none items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:flex"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          width: listPane.current?.clientWidth ?? width,
          direction: getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1,
        };
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (active?.pointerId === event.pointerId)
          updateWidth(active.width + (event.clientX - active.x) * active.direction);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
        drag.current = null;
      }}
      onDoubleClick={() => updateWidth(DEFAULT_WIDTH)}
      onKeyDown={(event) => {
        const current = listPane.current?.clientWidth ?? width;
        const direction = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          updateWidth(current + (event.key === "ArrowRight" ? 16 : -16) * direction);
        } else if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          updateWidth(event.key === "Home" ? MIN_WIDTH : maximum());
        }
      }}
    >
      <span className="h-full w-px bg-border group-hover:w-1 group-hover:bg-primary group-focus-visible:bg-primary" />
    </div>
  );
}
