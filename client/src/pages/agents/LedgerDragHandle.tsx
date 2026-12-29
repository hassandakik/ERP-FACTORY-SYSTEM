import { useRef, type PointerEvent } from "react";
import { GripVertical } from "lucide-react";
import { agentsText } from "@/i18n/catalog/agents";
import type { GlobalAccount } from "./useGlobalLedger";

export type MoveAccount = (
  id: string,
  group: string | null,
  target?: { anchor: string; after: boolean }
) => Promise<void>;

const rowSelector = "[data-ledger-key]";
const panelSelector = '[data-testid="agent-list-panel"]';

function dropTarget(event: PointerEvent<HTMLButtonElement>) {
  const { clientX, clientY, currentTarget } = event;
  const row = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>(rowSelector);
  if (!row || !currentTarget.closest(panelSelector)?.contains(row)) return;
  const rect = row.getBoundingClientRect();
  return { row, after: clientY > rect.top + rect.height / 2 };
}

function scrollNearEdge(row: HTMLElement, y: number) {
  let container = row.parentElement;
  while (container && !/auto|scroll/.test(getComputedStyle(container).overflowY)) {
    container = container.parentElement;
  }
  if (!container) return;
  const { top, bottom } = container.getBoundingClientRect();
  if (y < top + 36) container.scrollTop -= 18;
  if (y > bottom - 36) container.scrollTop += 18;
}

export function LedgerDragHandle({
  account,
  busy,
  onMove,
}: {
  account: GlobalAccount;
  busy: boolean;
  onMove: MoveAccount;
}) {
  const marker = useRef<HTMLElement | null>(null);
  const label = agentsText("agents.moveAccountShared");

  function clear() {
    marker.current?.style.removeProperty("box-shadow");
    marker.current = null;
  }

  function move(row: HTMLElement, after: boolean, keyboard = false) {
    const anchor = row.dataset.ledgerKey;
    if (!anchor || busy || anchor === account.id) return;
    // The shared move action already shows the error toast.
    const panel = row.closest(panelSelector);
    void onMove(account.id, row.dataset.ledgerGroup || null, { anchor, after })
      .then(() => {
        if (keyboard) requestAnimationFrame(() => restoreFocus(panel, account.id));
      })
      .catch(clear);
  }

  function preview(event: PointerEvent<HTMLButtonElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    clear();
    const target = dropTarget(event);
    if (!target || target.row.dataset.ledgerKey === account.id) return;
    marker.current = target.row;
    target.row.style.boxShadow = "inset 0 " + (target.after ? "-3px" : "3px") + " 0 hsl(var(--primary))";
    scrollNearEdge(target.row, event.clientY);
  }

  return (
    <button
      type="button"
      data-ledger-handle={account.id}
      title={label}
      aria-label={label + " — " + account.name}
      disabled={busy}
      className="touch-none cursor-grab rounded px-1 py-3 text-muted-foreground hover:bg-muted active:cursor-grabbing"
      onPointerDown={(event) => {
        if (event.isPrimary && event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={preview}
      onLostPointerCapture={clear}
      onPointerUp={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        clear();
        const target = dropTarget(event);
        if (target) move(target.row, target.after);
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const down = event.key === "ArrowDown";
        const rows = Array.from(
          event.currentTarget.closest(panelSelector)?.querySelectorAll<HTMLElement>(rowSelector) ?? []
        );
        const index = rows.findIndex((row) => row.dataset.ledgerKey === account.id);
        const next = rows[index + (down ? 1 : -1)];
        if (next) move(next, down, true);
      }}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
}

function restoreFocus(panel: Element | null, id: string) {
  if (!panel || document.activeElement !== document.body) return;
  const handles = panel.querySelectorAll<HTMLButtonElement>("[data-ledger-handle]");
  Array.from(handles)
    .find((handle) => handle.dataset.ledgerHandle === id)
    ?.focus();
}
