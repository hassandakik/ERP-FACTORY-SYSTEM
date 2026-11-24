import { clearRemoteEditableFocus, focusRemoteEditableElement } from "./remote-keyboard-control-policy";
import { isRegisteredRemoteControlAction } from "./remote-control-action-registry";
import {
  BLOCKED_SELECTOR,
  CLICKABLE_SELECTOR,
  DANGEROUS_TEXT,
  SAFE_ACTION_TEXT,
  elementDescriptor,
  isSameOriginNavigation,
  isUsableRemoteMouseViewport,
  type RemoteMouseCommandView,
  type RemoteMouseExecutionOptions,
  type RemoteMouseExecutionResult,
} from "./getRemoteMouseFrameContentBox";
import { mapRemoteMouseFramePoint } from "./remote-mouse-control-policy-helpers";
export {
  mapRemoteMouseFramePoint,
  parseFrameViewportFromDataset,
  REMOTE_WHEEL_DELTA_MODE_LINE,
  REMOTE_WHEEL_DELTA_MODE_PAGE,
  REMOTE_WHEEL_LINE_HEIGHT_PX,
  REMOTE_WHEEL_FALLBACK_PAGE_WIDTH_PX,
  REMOTE_WHEEL_FALLBACK_PAGE_HEIGHT_PX,
  normalizeRemoteWheelDelta,
} from "./remote-mouse-control-policy-helpers";
export {
  FRAME_POINT_EDGE_SLOP_PX,
  getRemoteMouseFrameContentBox,
  getRemoteMouseViewportMetrics,
  isUsableRemoteMouseViewport,
  normalizeRemoteMousePoint,
} from "./getRemoteMouseFrameContentBox";
export type {
  RemoteMouseCommandType,
  RemoteMouseCommandView,
  RemoteMouseExecutionOptions,
  RemoteMouseExecutionResult,
  RemoteMouseExecutionStatus,
  RemoteMouseFramePointMapping,
  RemoteMouseFrameSize,
  RemoteMouseFrameViewport,
  RemoteMouseViewportMetrics,
} from "./getRemoteMouseFrameContentBox";

/**
 * A control's own identity, without the text of anything nested inside it.
 *
 * `elementDescriptor` folds in `textContent`, which is right for the control
 * being clicked and wrong for its ancestors: a table or panel contains every
 * row's text, so testing an ancestor's text would block the whole page. The
 * attributes below name the ancestor itself, so they stay meaningful up the
 * tree.
 */
function controlIdentityDescriptor(element: Element): string {
  const href = element instanceof HTMLAnchorElement ? (element.getAttribute("href") ?? "") : "";
  return [
    element.getAttribute("aria-label"),
    element.getAttribute("title"),
    element.getAttribute("data-testid"),
    element.getAttribute("name"),
    href,
  ]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A click on a safe-looking control still fires every handler above it. An
 * inner "Open" span inside a row that deletes on click would pass the
 * nearest-control check while activating the deletion, so each enclosing
 * control is checked too — by its own identity, never by the text it wraps.
 */
function hasDangerousEnclosingControl(element: Element): boolean {
  let current = element.parentElement?.closest(CLICKABLE_SELECTOR) ?? null;
  while (current) {
    if (DANGEROUS_TEXT.test(controlIdentityDescriptor(current))) return true;
    current = current.parentElement?.closest(CLICKABLE_SELECTOR) ?? null;
  }
  return false;
}

// prettier-ignore
export function isRemoteMouseBlockedElement(element: Element | null): boolean {
  if (!element) return true;
  const blocked = element.closest(BLOCKED_SELECTOR);
  if (blocked) return true;

  const clickable = element.closest(CLICKABLE_SELECTOR);
  if (!clickable) return false;
  if (DANGEROUS_TEXT.test(elementDescriptor(clickable))) return true;
  return hasDangerousEnclosingControl(clickable);
}

/**
 * Controls without a registry action: explicitly marked safe, tabs and
 * disclosure summaries, same-origin links, or safe-sounding action text —
 * never anything that reads as dangerous.
 */
function isHeuristicallySafeControl(clickable: HTMLElement, location: Location): boolean {
  if (clickable.getAttribute("data-remote-control-safe") === "true") return true;
  if (clickable.getAttribute("role") === "tab" || clickable.tagName === "SUMMARY") return true;
  if (clickable instanceof HTMLAnchorElement) {
    return isSameOriginNavigation(clickable, location) && !DANGEROUS_TEXT.test(elementDescriptor(clickable));
  }

  const descriptor = elementDescriptor(clickable);
  return !!descriptor && SAFE_ACTION_TEXT.test(descriptor) && !DANGEROUS_TEXT.test(descriptor);
}

export function isAllowedRemoteClickElement(
  element: Element | null,
  location: Location = window.location
): element is HTMLElement {
  if (!element || isRemoteMouseBlockedElement(element)) return false;
  const clickable = element.closest(CLICKABLE_SELECTOR);
  if (!(clickable instanceof HTMLElement)) return false;

  // Explicit registry — generated allowlist via data-remote-control-action.
  // This is the primary usable allowlist: every allowlisted control carries
  // a vetted action from the registry. It cannot override blocked/dangerous
  // checks above, which fail closed first.
  const action = clickable.getAttribute("data-remote-control-action");
  if (action != null) {
    // Presence of the attribute opts the element into registry checking.
    // An unregistered action is not allowlisted, even if its text would
    // otherwise match the heuristic.
    if (isRegisteredRemoteControlAction(action.trim())) return true;
    return false;
  }

  return isHeuristicallySafeControl(clickable, location);
}

export const REMOTE_WHEEL_DELTA_MODE_PIXEL = 0;

// prettier-ignore
function canScrollInDirection(element: HTMLElement, deltaX: number, deltaY: number): boolean {
  const canScrollX =
    deltaX < 0
      ? element.scrollLeft > 0
      : deltaX > 0 && element.scrollLeft + element.clientWidth < element.scrollWidth;
  const canScrollY =
    deltaY < 0
      ? element.scrollTop > 0
      : deltaY > 0 && element.scrollTop + element.clientHeight < element.scrollHeight;
  return canScrollX || canScrollY;
}

// prettier-ignore
function nearestScrollableElement(
  element: Element | null,
  view: Window,
  deltaX: number,
  deltaY: number
): HTMLElement | null {
  let current = element instanceof HTMLElement ? element : null;
  while (current && current !== view.document.body) {
    const style = view.getComputedStyle(current);
    const scrollableX = /(auto|scroll)/.test(style.overflowX) && current.scrollWidth > current.clientWidth;
    const scrollableY = /(auto|scroll)/.test(style.overflowY) && current.scrollHeight > current.clientHeight;
    if ((scrollableX || scrollableY) && canScrollInDirection(current, deltaX, deltaY)) return current;
    current = current.parentElement;
  }
  return null;
}

function applyRemoteScroll(
  command: RemoteMouseCommandView,
  target: Element | null,
  view: Window,
  clientX: number,
  clientY: number
): RemoteMouseExecutionResult {
  const deltaX = typeof command.deltaX === "number" && Number.isFinite(command.deltaX) ? command.deltaX : 0;
  const deltaY = typeof command.deltaY === "number" && Number.isFinite(command.deltaY) ? command.deltaY : 0;
  if (deltaX === 0 && deltaY === 0) {
    return { status: "ignored", reason: "empty-scroll", clientX, clientY };
  }
  if (!target) {
    return { status: "ignored", reason: "no-target", clientX, clientY };
  }

  // Scrolling is exempt from frame-viewport staleness by design: the scroll
  // itself is what invalidates the captured scroll position, so requiring a
  // fresh frame would drop every scroll after the first. The anchor above
  // was still remapped through the frame snapshot, so the scroll targets
  // the container the controller was pointing at.
  const scrollTarget = nearestScrollableElement(target, view, deltaX, deltaY);
  if (scrollTarget) {
    scrollTarget.scrollBy({ left: deltaX, top: deltaY, behavior: "auto" });
  } else {
    view.scrollBy({ left: deltaX, top: deltaY, behavior: "auto" });
  }
  return { status: "executed", reason: null, clientX, clientY };
}

function applyRemoteClick(
  target: Element | null,
  onScreen: boolean,
  view: Window,
  options: RemoteMouseExecutionOptions,
  point: { clientX: number; clientY: number }
): RemoteMouseExecutionResult {
  // The click point was remapped through the frame snapshot above, so pure
  // viewport drift keeps the click on the aimed content. When the remapped
  // point falls outside the live viewport, the aimed content is no longer
  // visible and there is nothing accurate to click — ignore rather than land
  // on whatever moved into the clamped position.
  if (!onScreen) {
    return { status: "ignored", reason: "frame-point-offscreen", ...point };
  }

  if (!target) {
    return { status: "ignored", reason: "no-target", ...point };
  }

  if (options.keyboardEnabled && focusRemoteEditableElement(target)) {
    return { status: "executed", reason: null, ...point };
  }
  clearRemoteEditableFocus();

  if (isRemoteMouseBlockedElement(target)) {
    return { status: "blocked", reason: "protected-element", ...point };
  }

  if (!isAllowedRemoteClickElement(target, view.location)) {
    return { status: "blocked", reason: "action-not-allowlisted", ...point };
  }

  const clickable = target.closest(CLICKABLE_SELECTOR);
  if (!(clickable instanceof HTMLElement)) {
    return { status: "ignored", reason: "no-clickable-target", ...point };
  }

  try {
    clickable.focus({ preventScroll: true });
    clickable.click();
    return { status: "executed", reason: null, ...point };
  } catch {
    return { status: "ignored", reason: "click-failed", ...point };
  }
}

export function applyRemoteMouseCommand(
  command: RemoteMouseCommandView,
  documentRef: Document = document,
  view: Window = window,
  options: RemoteMouseExecutionOptions = {}
): RemoteMouseExecutionResult {
  const mappedPoint = mapRemoteMouseFramePoint(command.x, command.y, command.frameViewport, view);
  if (!mappedPoint) {
    // Separate causes: the controller sent an unusable point, or this window
    // has no viewport to land it in. Both refuse the command; the reason tells
    // the operator which one happened.
    const reason = isUsableRemoteMouseViewport(view) ? "invalid-coordinates" : "invalid-viewport";
    return { status: "ignored", reason, clientX: 0, clientY: 0 };
  }

  const { clientX, clientY, onScreen } = mappedPoint;
  const target = documentRef.elementFromPoint(clientX, clientY);

  if (command.type === "pointer-move") {
    return { status: "executed", reason: null, clientX, clientY };
  }

  if (command.type === "scroll") return applyRemoteScroll(command, target, view, clientX, clientY);

  return applyRemoteClick(target, onScreen, view, options, { clientX, clientY });
}
