import { fixedRenderIntegrationValue } from "../../config/fixedRenderIntegrationDefaults";
// Extracted from ./trainingMediaRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request } from "express";
import { createHash, createHmac } from "node:crypto";
import { TRAINING_MANIFEST_KEY } from "@shared/trainingMediaManifest";
import { authorizeFactoryPageAccess } from "../../lib/factoryAccessControl";
import { getErpUserPageAccess } from "../../storage/auth";
import { effectiveErpPageKeys } from "../../services/security/erpViewerPagePolicy";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { companies } from "@shared/schema";
import { resolveFactoryPageKey } from "@shared/factoryAccessRegistry";
import {
  ERP_POS_ROLE_ROUTES,
  canonicalErpAccessPath,
  getErpRouteFeatureKeys,
  isErpDeveloperOnlyRoute,
} from "@shared/erpRouteAccess";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { isPrivilegedRole } from "../../lib/privilegedRoles";

export const OBJECT_KEY = /^training\/videos\/[a-z0-9-]+\/[a-f0-9]{40}\.(?:webm|mp4|vtt|png)$/;

const EMPTY_HASH = createHash("sha256").update("").digest("hex");

/** Mirrors the non-sensitive, public guide catalog: server-side permission check. */
const PAGE_FOR_TOPIC: Readonly<Record<string, { mode: "erp" | "factory"; key?: string }>> = {
  "factory-overview": { mode: "factory", key: "factory/production-report" },
  "factory-stock-entry": { mode: "factory", key: "factory/stock-entry" },
  "factory-raw-materials": { mode: "factory", key: "factory/raw-materials" },
  "factory-bale-explorer": { mode: "factory", key: "factory/bales-hub" },
  "factory-containers": { mode: "factory", key: "factory/containers-hub" },
  "factory-stock-allocation": { mode: "factory", key: "factory/stock-allocation-v5" },
  "factory-invoicing": { mode: "factory", key: "factory/invoicing" },
  "factory-payroll": { mode: "factory", key: "factory/payroll-hub" },
  "factory-accounts": { mode: "factory", key: "factory/accounts" },
  "factory-analytics": { mode: "factory", key: "factory/analytics" },
  "erp-tracking": { mode: "erp" },
  "erp-inventory": { mode: "erp", key: "location_inventory" },
  "erp-pos": { mode: "erp", key: "pos" },
  "erp-vouchers": { mode: "erp", key: "vouchers" },
  "erp-daybook": { mode: "erp", key: "daybook" },
  "erp-reports": { mode: "erp", key: "sales_report" },
};

type TopicDestination = {
  mode: "erp" | "factory" | "sp";
  key?: string;
  erpKeys?: readonly string[];
  route?: string;
};

/**
 * Where a published recording leads. The original tours keep their reviewed
 * mapping; recordings of any other page carry its route in the manifest and
 * follow that page's own permission (Factory registry key, ERP page grants,
 * or the Supplier Partner workspace).
 */
function destinationFor(topic: string, route: string | undefined): TopicDestination | null {
  const reviewed = PAGE_FOR_TOPIC[topic];
  if (reviewed) return reviewed;
  if (!route) return null;
  if (route.startsWith("/factory/")) {
    const key = resolveFactoryPageKey(route);
    return key ? { mode: "factory", key } : null;
  }
  if (route === "/sp" || route.startsWith("/sp/")) return { mode: "sp" };
  return { mode: "erp", erpKeys: getErpRouteFeatureKeys(route), route: canonicalErpAccessPath(route) };
}

export async function canStreamTopic(req: Request, topic: string, route?: string): Promise<boolean> {
  const destination = destinationFor(topic, route);
  if (!destination) return false;
  const context = await getActiveCompanyPermissionContext(req);
  const [company] = await db
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, context.companyId))
    .limit(1);
  const isFactory = company?.companyType === "factory" || company?.companyType === "factory_v2";
  const isSupplierPartner = company?.companyType === "supplier_partner";
  if (destination.mode === "factory" && !isFactory) return false;
  if (destination.mode === "erp" && isFactory) return false;
  if (destination.mode === "sp") return isSupplierPartner;
  if (destination.erpKeys && destination.route) {
    // Same rule as the ERP sidebar (AppSidebar isItemVisible).
    if (isErpDeveloperOnlyRoute(destination.route)) return hasRolePermission(context.role, "system.developer");
    if (isPrivilegedRole(context.role)) return true;
    if (hasRolePermission(context.role, "pos.terminal")) return ERP_POS_ROLE_ROUTES.includes(destination.route);
    const granted = effectiveErpPageKeys(context.role, await getErpUserPageAccess(context.companyId, context.userId));
    if (destination.erpKeys.length > 0) return destination.erpKeys.some((key) => granted.includes(key));
    // A page without its own grant is open to anyone who has been given any ERP page.
    return granted.length > 0;
  }
  if (!destination.key) return true;
  if (destination.mode === "factory") {
    const decision = await authorizeFactoryPageAccess(req, destination.key);
    return decision.allowed;
  }
  if (isPrivilegedRole(context.role)) return true;
  const saved = await getErpUserPageAccess(context.companyId, context.userId);
  return effectiveErpPageKeys(context.role, saved).includes(destination.key);
}

/**
 * The authenticated ERP server never holds Vercel Blob credentials. It grants
 * one signed read per approved immutable media key through the OIDC gateway.
 * Vercel's short-lived object URL is consumed on the server (not sent to users).
 */
const GRANT_REUSE_MS = 40_000; // the gateway's read URLs live 60 s

export const grantCache = new Map<string, { url: string; expiresAt: number }>();

export async function authenticatedVercelTrainingObjectRequest(
  key: string,
  range?: string
): Promise<{ url: string; headers: Record<string, string> } | null> {
  // A video player issues many byte-range requests per play; reuse a fresh
  // grant instead of a gateway round trip (about a second) for every one.
  const cached = key === TRAINING_MANIFEST_KEY ? undefined : grantCache.get(key);
  if (cached && Date.now() < cached.expiresAt) return { url: cached.url, headers: range ? { range } : {} };
  const gatewayUrl = fixedRenderIntegrationValue("TRAINING_MEDIA_GATEWAY_URL") || "";
  const secret = process.env.TRAINING_GATEWAY_READ_SECRET || "";
  const approvedGateway = "https://erp-training-storage-access.vercel.app";
  if (
    gatewayUrl !== approvedGateway ||
    secret.length < 40 ||
    !(OBJECT_KEY.test(key) || key === TRAINING_MANIFEST_KEY)
  ) {
    return null;
  }
  const time = Date.now().toString();
  const signature = createHmac("sha256", secret)
    .update("GET\n" + key + "\n" + time)
    .digest("hex");
  try {
    const requestUrl = approvedGateway + "/api/sign?key=" + encodeURIComponent(key);
    const grant = await fetch(requestUrl, {
      headers: { "x-training-time": time, "x-training-signature": signature },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!grant.ok) return null;
    const body = (await grant.json()) as { url?: unknown };
    if (typeof body.url !== "string" || body.url.length > 8000) return null;
    const url = new URL(body.url);
    if (invalidStorageUrl(url, key) || !url.searchParams.has("vercel-blob-signature")) return null;
    if (key !== TRAINING_MANIFEST_KEY) {
      if (grantCache.size > 200) grantCache.clear();
      grantCache.set(key, { url: url.toString(), expiresAt: Date.now() + GRANT_REUSE_MS });
    }
    return { url: url.toString(), headers: range ? { range } : {} };
  } catch {
    return null;
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: Buffer | string, message: string): Buffer {
  return createHmac("sha256", key).update(message).digest();
}

function storageConfig() {
  const endpoint = process.env.TRAINING_MEDIA_S3_ENDPOINT || "";
  const bucket = process.env.TRAINING_MEDIA_S3_BUCKET || "";
  const accessKey = process.env.TRAINING_MEDIA_S3_ACCESS_KEY || "";
  const secretKey = process.env.TRAINING_MEDIA_S3_SECRET_KEY || "";
  const region = process.env.TRAINING_MEDIA_S3_REGION || "auto";
  const urlStyle = process.env.TRAINING_MEDIA_S3_URL_STYLE || "path";
  if (!endpoint || !bucket || !accessKey || !secretKey) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (
    unsafeMediaUrl(url) ||
    url.hash ||
    !/^[a-z0-9.-]+$/i.test(url.hostname) ||
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) ||
    !/^[a-z0-9-]+$/i.test(region) ||
    !["path", "virtual-host"].includes(urlStyle)
  )
    return null;
  // Railway Buckets use virtual-hosted-style S3 URLs; legacy S3 endpoints may use path style.
  // Block bucket names with periods for virtual-host style to avoid TLS wildcard mismatches.
  if (urlStyle === "virtual-host" && bucket.includes(".")) return null;
  return { url, bucket, accessKey, secretKey, region, urlStyle };
}

export function signedTrainingObjectRequest(
  key: string,
  range?: string
): { url: string; headers: Record<string, string> } | null {
  const cfg = storageConfig();
  if (!cfg || !OBJECT_KEY.test(key)) return null;
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const day = date.slice(0, 8);
  const scope = day + "/" + cfg.region + "/s3/aws4_request";
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  const canonicalPath = cfg.urlStyle === "virtual-host" ? "/" + encodedKey : "/" + cfg.bucket + "/" + encodedKey;
  const host = cfg.urlStyle === "virtual-host" ? cfg.bucket + "." + cfg.url.host : cfg.url.host;
  const canonicalHeaders = "host:" + host + "\nx-amz-content-sha256:" + EMPTY_HASH + "\nx-amz-date:" + date + "\n";
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = ["GET", canonicalPath, "", canonicalHeaders, signedHeaders, EMPTY_HASH].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", date, scope, sha256(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac("AWS4" + cfg.secretKey, day), cfg.region), "s3"), "aws4_request");
  const signature = hmac(signingKey, stringToSign).toString("hex");
  const headers: Record<string, string> = {
    "x-amz-date": date,
    "x-amz-content-sha256": EMPTY_HASH,
    authorization:
      "AWS4-HMAC-SHA256 Credential=" +
      cfg.accessKey +
      "/" +
      scope +
      ", SignedHeaders=" +
      signedHeaders +
      ", Signature=" +
      signature,
  };
  if (range) headers.range = range;
  return { url: cfg.url.protocol + "//" + host + canonicalPath, headers };
}

function invalidStorageUrl(url: URL, key: string) {
  return (
    url.protocol !== "https:" ||
    url.host !== "txyfgtsysrceqhoj.private.blob.vercel-storage.com" ||
    url.pathname !== "/" + key ||
    !url.searchParams.has("vercel-blob-delegation")
  );
}

function unsafeMediaUrl(url: URL) {
  return url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search;
}
