import type { Unit } from "./types";

export function rentPaid(u: Pick<Unit, "contract" | "isInternalLeaseProjection" | "totalPaid" | "outstanding">) {
  return !!u.contract && !u.isInternalLeaseProjection && Number(u.totalPaid) > 0 && u.outstanding === 0;
}

export function guaranteePaid(c: {
  guaranteePostedToStatement: boolean;
  guaranteePostedAmount: string | null;
  guaranteeAmount: string;
}) {
  return (
    c.guaranteePostedToStatement &&
    Number(c.guaranteeAmount) > 0 &&
    Number(c.guaranteePostedAmount) === Number(c.guaranteeAmount)
  );
}
