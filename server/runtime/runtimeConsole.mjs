/**
 * The console sink for the plain-ESM runtime modules that `node --import`
 * preloads before the application (startupPreload.mjs, runtimeMemoryGuard.mjs
 * and what they import). Those modules run before server/lib/logger.ts exists,
 * so they write here instead; this file and the logger are the only server
 * files ESLint's no-console rule allows to touch `console`.
 */
export const runtimeConsole = {
  log: (...args) => console.log(...args),
  warn: (...args) => console.warn(...args),
  error: (...args) => console.error(...args),
};
