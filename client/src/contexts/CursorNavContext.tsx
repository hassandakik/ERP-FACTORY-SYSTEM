import { createContext, useCallback, useContext, useMemo, useState } from "react";

interface CursorNavConfig {
  canNavigateUp: boolean;
  canNavigateDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onEnter?: () => void;
}

interface CursorNavContextValue {
  config: CursorNavConfig | null;
  registerCursorNav: (config: CursorNavConfig) => void;
  clearCursorNav: () => void;
}

const CursorNavContext = createContext<CursorNavContextValue>({
  config: null,
  registerCursorNav: () => {
    // Default before CursorNavProvider mounts: nowhere to register cursor navigation.
  },
  clearCursorNav: () => {
    // Default before CursorNavProvider mounts: no cursor navigation to clear.
  },
});

export function CursorNavProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<CursorNavConfig | null>(null);

  const registerCursorNav = useCallback((cfg: CursorNavConfig) => {
    setConfig(cfg);
  }, []);

  const clearCursorNav = useCallback(() => {
    setConfig(null);
  }, []);

  const value = useMemo(
    () => ({ config, registerCursorNav, clearCursorNav }),
    [config, registerCursorNav, clearCursorNav]
  );
  return <CursorNavContext.Provider value={value}>{children}</CursorNavContext.Provider>;
}

export function useCursorNav() {
  return useContext(CursorNavContext);
}
