/**
 * Optimistic concurrency for the voucher edit forms.
 *
 * GET /api/vouchers/:id returns the voucher's `editVersion`. The version an
 * edit is made against is the one the form was filled from, not the latest
 * cached copy: a realtime refresh can update the cached voucher while the form
 * still shows the old values. So the hydration step records it here and the
 * save sends it back as `expectedVersion`; the server answers 409
 * STALE_DOCUMENT when someone else saved the voucher in between.
 */
const hydratedVersions = new Map<number, string>();

export const STALE_DOCUMENT_CODE = "STALE_DOCUMENT";

/** Record the version of the voucher the edit form was just filled from. */
export function rememberHydratedVoucherVersion(voucher: { id: number; editVersion?: unknown }): void {
  if (typeof voucher.editVersion === "string" && voucher.editVersion) {
    hydratedVersions.set(voucher.id, voucher.editVersion);
  } else {
    hydratedVersions.delete(voucher.id);
  }
}

/** `{ expectedVersion }` for the edit of `voucherId`, or nothing when the form has no version. */
export function expectedVersionField(voucherId: number | null | undefined): { expectedVersion?: string } {
  if (!voucherId) return {};
  const version = hydratedVersions.get(voucherId);
  return version ? { expectedVersion: version } : {};
}

export function isStaleDocumentError(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === STALE_DOCUMENT_CODE;
}
