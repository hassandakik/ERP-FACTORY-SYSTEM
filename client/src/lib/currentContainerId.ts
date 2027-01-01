/** The container whose detail page is open, or null elsewhere. */
export function currentContainerId(): string | null {
  const match = window.location.pathname.match(/^\/(?:properties\/)?containers\/(\d+)\/?$/);
  return match?.[1] ?? null;
}
