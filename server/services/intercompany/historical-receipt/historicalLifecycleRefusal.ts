/**
 * The trade itself does not qualify for the requested historical change. Unlike
 * the plain errors beside it, which mean the environment or the caller could
 * not be verified, the reason is a business rule the user can act on.
 */
export class HistoricalLifecycleRefusal extends Error {
  readonly status = 409;
  readonly code = "IC_EDIT_NOT_ELIGIBLE";

  constructor(message: string) {
    super(message);
    this.name = "HistoricalLifecycleRefusal";
  }
}
