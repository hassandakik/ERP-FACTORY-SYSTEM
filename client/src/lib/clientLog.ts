/**
 * The browser's log sink. Client code reports recoverable failures and
 * diagnostics here rather than calling `console` directly, so there is one
 * place to route or silence them; this is the only client file ESLint's
 * no-console rule allows to touch `console`.
 */
export const clientLog = {
  warn: (...args: unknown[]): void => console.warn(...args),
  error: (...args: unknown[]): void => console.error(...args),
};
