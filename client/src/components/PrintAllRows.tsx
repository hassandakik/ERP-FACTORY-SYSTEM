import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

/**
 * True while a react-to-print job is copying the page. DirectoryChunks mounts
 * every row then, because react-to-print clones the DOM into its own iframe and
 * the main window's `beforeprint` event (which DirectoryChunks also handles)
 * does not fire before that copy is taken.
 */
const PrintAllRowsContext = createContext(false);

export function usePrintingAllRows(): boolean {
  return useContext(PrintAllRowsContext);
}

export function PrintAllRowsProvider({ value, children }: { value: boolean; children: ReactNode }) {
  return <PrintAllRowsContext.Provider value={value}>{children}</PrintAllRowsContext.Provider>;
}

/** Callbacks for useReactToPrint that mount every row before the copy and release them after. */
export function usePrintAllRowsState() {
  const [printingAll, setPrintingAll] = useState(false);
  const onBeforePrint = useCallback(async () => {
    flushSync(() => setPrintingAll(true));
  }, []);
  const onAfterPrint = useCallback(() => setPrintingAll(false), []);
  return { printingAll, onBeforePrint, onAfterPrint };
}
