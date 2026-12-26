import { useEffect, useState } from "react";

/**
 * Opens the page search from the header or with Ctrl+/ (Cmd+/). The search loads its page lists
 * only when it is first wanted, so the shortcut lives here and works from the first paint.
 */
export function useCommandPaletteLauncher(enabled: boolean) {
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const openFromShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "/") return;
      event.preventDefault();
      setWanted(true);
      setOpen((current) => !current);
    };
    window.addEventListener("keydown", openFromShortcut);
    return () => window.removeEventListener("keydown", openFromShortcut);
  }, [enabled]);

  const show = () => {
    setWanted(true);
    setOpen(true);
  };
  return { open, setOpen, wanted, show };
}
