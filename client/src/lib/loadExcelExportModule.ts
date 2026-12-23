function isModuleLoadFailure(error: unknown): boolean {
  const details = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /dynamically imported module|Loading chunk|Importing a module script failed|Unable to preload CSS|ChunkLoadError/i.test(
    details
  );
}

const isOnline = () => typeof window === "undefined" || window.navigator.onLine;

/**
 * Load the Excel engine, trying a second time after a failed download. An export
 * button sits on screens with unsaved work, so a failure is reported to the user
 * and never reloads the page.
 */
export async function loadExcelExportModule<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load().catch((error: unknown) => {
      if (!isModuleLoadFailure(error) || !isOnline()) throw error;
      return load();
    });
  } catch (error: unknown) {
    if (!isModuleLoadFailure(error) || typeof window === "undefined") throw error;

    if (!isOnline()) {
      throw new Error("Excel export is unavailable offline. Reconnect and try again.", { cause: error });
    }
    throw new Error(
      "The Excel export module could not load. Save any changes, refresh the page if needed, and export again.",
      { cause: error }
    );
  }
}
