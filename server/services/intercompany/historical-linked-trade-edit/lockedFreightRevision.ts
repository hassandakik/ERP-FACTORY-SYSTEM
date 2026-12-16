/** Require a single change to freight on the same creditor. The authoritative
 * comparison uses the normalized plan built from both locked PO rows. */
export function assertLockedFreightRevision(
  plan: { changed: readonly string[]; goodsDelta: string; totalDelta: string } | undefined,
  changedLines: boolean,
  changingPayer: boolean,
  postingDate: string,
  businessDate: string,
) {
  if (
    postingDate !== businessDate ||
    changedLines ||
    changingPayer ||
    !plan ||
    plan.goodsDelta !== "0.00" ||
    plan.changed.length !== 1 ||
    plan.changed[0] !== "freight" ||
    !/^-?\d+\.\d{2}$/.test(plan.totalDelta) ||
    Number(plan.totalDelta) === 0
  ) {
    throw new Error("Only a freight amount change on the current open business day is allowed");
  }
}

/** A freight-only update must leave NULL and higher-precision charges intact.
 * The normalized cost plan is evidence for arithmetic, not a full row image. */
export function freightOnlyPatch(plan: {
  changed: readonly string[];
  goodsDelta: string;
  after: { freight: string };
}) {
  if (plan.goodsDelta !== "0.00" || plan.changed.length !== 1 || plan.changed[0] !== "freight") return undefined;
  return { freight: plan.after.freight, chargesEdited: true };
}
