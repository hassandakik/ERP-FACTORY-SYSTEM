/**
 * Adapts an async function to a callback slot that expects no return value
 * (an onClick, an onSubmit, an event listener). The handler runs exactly as it
 * would if passed directly; the returned promise is deliberately not awaited,
 * so a handler that can fail must catch and report its own errors, as the
 * existing handlers do with toasts.
 */
export function voidAsync<Args extends unknown[]>(handler: (...args: Args) => unknown): (...args: Args) => void {
  return (...args: Args) => {
    void handler(...args);
  };
}
