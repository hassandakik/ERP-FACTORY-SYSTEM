// Extracted from ./loadingDispatchOrderOverviewRoutes.ts
/** A dispatch report failure with its HTTP status and machine-readable code. */
export class OverviewError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}
