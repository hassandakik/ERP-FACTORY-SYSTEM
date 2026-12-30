import { isRoleIn, ADMIN_OR_OWNER_ROLES } from "@shared/roleGroups";
import { createHmac, timingSafeEqual } from "node:crypto";

const lifetime = 90 * 24 * 60 * 60 * 1000;

function sign(payload: string, secret: string) {
  return createHmac("sha256", secret)
    .update("retail-catalog-v1:" + payload)
    .digest("base64url");
}

export function createCatalogLink(companyId: number, secret: string, now = Date.now()) {
  const payload = companyId + "." + (now + lifetime);
  return payload + "." + sign(payload, secret);
}

export function catalogCompany(token: string, secret: string | undefined, now = Date.now()) {
  if (!secret || !/^[1-9]\d{0,9}\.\d{13}\.[\w-]{43}$/.test(token)) return null;
  const [id, expiry, signature] = token.split(".");
  if (Number(expiry) <= now || Number(id) > 2147483647) return null;
  const expected = sign(id + "." + expiry, secret);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature)) ? Number(id) : null;
}

export function mayShareCatalog(
  context: { companyId: number; role: string; assignedLocationId: number | null; posViewOnly: boolean },
  companyId: number,
  requested: string
) {
  return (
    context.companyId === companyId &&
    requested === String(companyId) &&
    context.assignedLocationId === null &&
    !context.posViewOnly &&
    isRoleIn(ADMIN_OR_OWNER_ROLES, context.role)
  );
}

export function catalogPhotoId(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^\/api\/(?:retail\/media\/(\d+)|files\/(\d+)\/preview)$/.exec(value);
  const id = Number(match?.[1] ?? match?.[2]);
  return id > 0 && id <= 2147483647 ? id : null;
}
