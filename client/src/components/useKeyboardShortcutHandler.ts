// Extracted from ./KeyboardShortcuts.tsx
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { useLocation } from "wouter";

const SEARCH_INPUT_SELECTOR =
  'input[type="search"], input[placeholder*="earch"], input[data-testid*="search"], input[data-testid*="Search"]';

const MODE_ROUTES: Record<string, string> = {
  Digit1: "/",
  Digit2: "/factory/stock-entry",
  Digit3: "/properties/rentals",
};

const FACTORY_ALT_ROUTES: Record<string, string> = {
  o: "/factory/intelligence/dashboard",
  d: "/factory/daybook",
  a: "/factory/accounts",
  s: "/factory/stock-allocation-v5",
  r: "/factory/raw-materials",
  b: "/factory/bales-hub",
  i: "/factory/invoicing",
  c: "/factory/containers-hub",
  p: "/factory/parties",
  v: "/factory/vouchers",
};

const ERP_ALT_ROUTES: Record<string, string> = {
  t: "/tracking",
  d: "/financial-overview",
  a: "/accounts",
  v: "/vouchers",
  i: "/inventory",
  s: "/settings",
  p: "/parties",
  c: "/containers-otw",
};

type Navigate = (to: string) => void;

function routeFor(routes: Record<string, string>, key: string): string | undefined {
  return Object.hasOwn(routes, key) ? routes[key] : undefined;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const tag = (target as HTMLElement)?.tagName?.toLowerCase();
  return tag === "input" || tag === "textarea" || Boolean((target as HTMLElement)?.isContentEditable);
}

function isFocusSearchShortcut(e: KeyboardEvent): boolean {
  return (
    ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey) && !e.shiftKey) ||
    (e.key === "/" && !e.ctrlKey && !e.metaKey)
  );
}

/** `?` toggles the shortcut sheet; Ctrl/Cmd+K and `/` focus the page's search box. */
function handlePlainShortcut(e: KeyboardEvent, setOpen: Dispatch<SetStateAction<boolean>>) {
  if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    setOpen((v) => !v);
    return;
  }

  if (isFocusSearchShortcut(e)) {
    e.preventDefault();
    document.querySelector<HTMLInputElement>(SEARCH_INPUT_SELECTOR)?.focus();
  }
}

function navigateFromMap(e: KeyboardEvent, routes: Record<string, string>, key: string, navigate: Navigate) {
  const route = routeFor(routes, key);
  if (!route) return;
  e.preventDefault();
  navigate(route);
}

interface LChord {
  pendingLRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  awaitingIRef: MutableRefObject<boolean>;
  clearLChord: () => void;
}

/** Factory Alt+ shortcuts, including the Alt+L (loadings) / Alt+L, I (location inventory) chord. */
function handleFactoryAltKey(e: KeyboardEvent, key: string, chord: LChord, navigate: Navigate) {
  const { pendingLRef, awaitingIRef, clearLChord } = chord;
  // L chord: if awaiting I, check now
  if (awaitingIRef.current) {
    if (key === "i") {
      e.preventDefault();
      clearLChord();
      navigate("/factory/location-inventory");
      return;
    }
    clearLChord();
    // fall through to handle new key
  }

  if (key === "l") {
    e.preventDefault();
    awaitingIRef.current = true;
    pendingLRef.current = setTimeout(() => {
      awaitingIRef.current = false;
      navigate("/factory/sales/loadings");
    }, 700);
    return;
  }

  navigateFromMap(e, FACTORY_ALT_ROUTES, key, navigate);
}

export function useKeyboardShortcutHandler() {
  const [open, setOpen] = useState(false);
  const [location, navigate] = useLocation();
  const isFactory = location.startsWith("/factory");

  // L chord: Alt+L → wait for I to go to Location Inventory, else go to Loadings
  const pendingLRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const awaitingIRef = useRef(false);

  const clearLChord = useCallback(() => {
    if (pendingLRef.current) {
      clearTimeout(pendingLRef.current);
      pendingLRef.current = null;
    }
    awaitingIRef.current = false;
  }, []);

  useEffect(() => {
    const handler = () => setOpen(true);
    document.addEventListener("show-keyboard-shortcuts", handler);
    return () => document.removeEventListener("show-keyboard-shortcuts", handler);
  }, []);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (open && e.key === "Escape") {
        setOpen(false);
        return;
      }

      // Non-Alt shortcuts that still work while typing elsewhere are excluded below
      if (!e.altKey) {
        if (!isTypingTarget(e.target)) handlePlainShortcut(e, setOpen);
        return;
      }

      // ── All Alt+ shortcuts below ─────────────────────────────────────────────
      if (e.ctrlKey || e.metaKey) return; // ignore Ctrl+Alt / Cmd+Alt combos

      const key = e.key.toLowerCase();

      // Mode switching — Alt+1/2/3
      const modeRoute = routeFor(MODE_ROUTES, e.code);
      if (modeRoute) {
        e.preventDefault();
        clearLChord();
        navigate(modeRoute);
        return;
      }

      // ── Factory quick-nav ────────────────────────────────────────────────────
      if (isFactory) {
        handleFactoryAltKey(e, key, { pendingLRef, awaitingIRef, clearLChord }, navigate);
        return;
      }

      // ── ERP quick-nav ────────────────────────────────────────────────────────
      navigateFromMap(e, ERP_ALT_ROUTES, key, navigate);
    },
    [open, navigate, isFactory, clearLChord]
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
  return { open, setOpen, isFactory, clearLChord };
}
