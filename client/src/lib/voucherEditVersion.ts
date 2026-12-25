/**
 * Optimistic concurrency for the voucher edit forms.
 *
 * GET /api/vouchers/:id, /api/credit-notes/:id and /api/stock-transfers return
 * the voucher's `editVersion`. The version an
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

/**
 * The version of a form filled from two reads of the same voucher (a transfer's
 * header and its lines). Reads of different moments give a version the server
 * never issued, so the save is refused instead of writing back the older half.
 */
export function sharedEditVersion(header: { editVersion?: unknown }, lines: { editVersion?: unknown }): unknown {
  if (!header.editVersion || !lines.editVersion) return undefined;
  return header.editVersion === lines.editVersion
    ? lines.editVersion
    : `${String(header.editVersion)}+${String(lines.editVersion)}`;
}

/**
 * Sends one step of a voucher edit with the version it was made against, and
 * keeps the version the server returns: a transfer is saved in two requests, and
 * the second one (or a retry) must not be refused because of the first.
 */
export async function sendVersionedEdit<Saved extends object>(
  request: (method: string, url: string, body?: unknown) => Promise<Response>,
  step: { method: "PATCH" | "PUT"; url: string; voucherId: number; body: object }
): Promise<Saved> {
  const response = await request(step.method, step.url, { ...step.body, ...expectedVersionField(step.voucherId) });
  const saved = (await response.json()) as Saved & { editVersion?: unknown };
  rememberHydratedVoucherVersion({ id: step.voucherId, editVersion: saved?.editVersion });
  return saved;
}

export function isStaleDocumentError(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === STALE_DOCUMENT_CODE;
}
