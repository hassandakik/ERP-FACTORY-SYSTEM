import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useReactToPrint } from "react-to-print";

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

/**
 * Print through react-to-print with every row mounted while it copies the
 * content, so the printout is complete even though the screen mounts nearby
 * rows only. Attach `printRef` to the printed content and pass `printingAll`
 * to PrintAllRowsProvider.
 */
export function usePrintAllRows() {
  const printRef = useRef<HTMLDivElement>(null);
  const [printingAll, setPrintingAll] = useState(false);
  const onBeforePrint = useCallback(async () => {
    flushSync(() => setPrintingAll(true));
  }, []);
  const onAfterPrint = useCallback(() => setPrintingAll(false), []);
  const handlePrint = useReactToPrint({ contentRef: printRef, onBeforePrint, onAfterPrint });
  return { printRef, printingAll, handlePrint };
}
