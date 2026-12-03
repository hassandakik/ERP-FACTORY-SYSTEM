/**
 * Recover failed lazy Excel imports even when the export button catches them.
 * Only import failures are passed here; workbook validation/write failures
 * must not trigger a page refresh. Never replay an export after navigation.
 */
export async function loadExcelExportModule<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error: unknown) {
    const details = error instanceof Error ? `${error.name} ${error.message}` : String(error);
    const isChunkFailure =
      /dynamically imported module|Loading chunk|Importing a module script failed|Unable to preload CSS|ChunkLoadError|error loading dynamically imported module/i.test(
        details
      );
    if (!isChunkFailure || typeof window === "undefined") throw error;

    if (!window.navigator.onLine) {
      throw new Error("Excel export is unavailable offline. Reconnect and try again.", { cause: error });
    }
    // The existing application recovery handles cache updates and reload bounds.
    window.dispatchEvent(new Event("erp:asset-load-failed"));
    throw new Error(
      "The Excel export module could not load. Save any changes, refresh the page if needed, and export again.",
      { cause: error }
    );
  }
}
