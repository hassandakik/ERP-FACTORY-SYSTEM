// Extracted from ./KeyboardShortcuts.tsx
import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation } from "wouter";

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
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const isTyping = tag === "input" || tag === "textarea" || (e.target as HTMLElement)?.isContentEditable;

      if (open && e.key === "Escape") {
        setOpen(false);
        return;
      }

      // Non-Alt shortcuts that still work while typing elsewhere are excluded below
      if (!e.altKey) {
        if (isTyping) return;

        if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          setOpen((v) => !v);
          return;
        }

        if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
          e.preventDefault();
          document
            .querySelector<HTMLInputElement>(
              'input[type="search"], input[placeholder*="earch"], input[data-testid*="search"], input[data-testid*="Search"]'
            )
            ?.focus();
          return;
        }

        if (e.key === "/" && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          document
            .querySelector<HTMLInputElement>(
              'input[type="search"], input[placeholder*="earch"], input[data-testid*="search"], input[data-testid*="Search"]'
            )
            ?.focus();
          return;
        }
        return;
      }

      // ── All Alt+ shortcuts below ─────────────────────────────────────────────
      if (e.ctrlKey || e.metaKey) return; // ignore Ctrl+Alt / Cmd+Alt combos

      const key = e.key.toLowerCase();

      // Mode switching — Alt+1/2/3
      if (e.code === "Digit1") {
        e.preventDefault();
        clearLChord();
        navigate("/");
        return;
      }
      if (e.code === "Digit2") {
        e.preventDefault();
        clearLChord();
        navigate("/factory/stock-entry");
        return;
      }
      if (e.code === "Digit3") {
        e.preventDefault();
        clearLChord();
        navigate("/properties/rentals");
        return;
      }

      // ── Factory quick-nav ────────────────────────────────────────────────────
      if (isFactory) {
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

        if (key === "o") {
          e.preventDefault();
          navigate("/factory/intelligence/dashboard");
          return;
        }
        if (key === "d") {
          e.preventDefault();
          navigate("/factory/daybook");
          return;
        }
        if (key === "a") {
          e.preventDefault();
          navigate("/factory/accounts");
          return;
        }
        if (key === "s") {
          e.preventDefault();
          navigate("/factory/stock-allocation-v5");
          return;
        }
        if (key === "r") {
          e.preventDefault();
          navigate("/factory/raw-materials");
          return;
        }
        if (key === "b") {
          e.preventDefault();
          navigate("/factory/bales-hub");
          return;
        }
        if (key === "i") {
          e.preventDefault();
          navigate("/factory/invoicing");
          return;
        }
        if (key === "c") {
          e.preventDefault();
          navigate("/factory/containers-hub");
          return;
        }
        if (key === "p") {
          e.preventDefault();
          navigate("/factory/parties");
          return;
        }
        if (key === "v") {
          e.preventDefault();
          navigate("/factory/vouchers");
          return;
        }
        return;
      }

      // ── ERP quick-nav ────────────────────────────────────────────────────────
      if (key === "t") {
        e.preventDefault();
        navigate("/tracking");
        return;
      }
      if (key === "d") {
        e.preventDefault();
        navigate("/financial-overview");
        return;
      }
      if (key === "a") {
        e.preventDefault();
        navigate("/accounts");
        return;
      }
      if (key === "v") {
        e.preventDefault();
        navigate("/vouchers");
        return;
      }
      if (key === "i") {
        e.preventDefault();
        navigate("/inventory");
        return;
      }
      if (key === "s") {
        e.preventDefault();
        navigate("/settings");
        return;
      }
      if (key === "p") {
        e.preventDefault();
        navigate("/parties");
        return;
      }
      if (key === "c") {
        e.preventDefault();
        navigate("/containers-otw");
        return;
      }
    },
    [open, navigate, isFactory, clearLChord]
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
  return { open, setOpen, isFactory, clearLChord };
}
