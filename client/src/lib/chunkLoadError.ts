// Check every possible place the chunk error text might live.
// IMPORTANT: Only match genuine network-level chunk loading failures.
// Do NOT match based on stack trace paths — production JS files have hashed
// names like /assets/Foo-ABC123.js which appear in ALL stack traces, causing
// real runtime errors to be misclassified as chunk errors and triggering
// an infinite "New version available" reload loop.
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const candidates: string[] = [];
  if (typeof error === "string") {
    candidates.push(error);
  } else if (error && typeof error === "object") {
    const e = error as { message?: unknown; name?: unknown; toString?: () => string };
    if (e.message) candidates.push(String(e.message));
    if (e.name) candidates.push(String(e.name));
    try {
      if (typeof e.toString === "function") candidates.push(e.toString());
    } catch {
      /* ignore */
    }
  }
  const combined = candidates.join(" ");
  return (
    combined.includes("dynamically imported module") ||
    combined.includes("Loading chunk") ||
    combined.includes("Importing a module script failed") ||
    combined.includes("Unable to preload CSS") ||
    combined.includes("ChunkLoadError") ||
    combined.includes("Page module loading timed out") ||
    (error as { name: "ChunkLoadError" })?.name === "ChunkLoadError"
  );
}
