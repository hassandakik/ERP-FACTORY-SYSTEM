import type { Express } from "express";
import { ZodError } from "zod";
import { otpConfiguration } from "../services/retail/onlineOrderOtpConfiguration";
import { sendOrderPhoneCode } from "../services/retail/onlineOrderOtpDelivery";
import {
  phoneChallengeInput,
  verificationCode,
  phoneVerificationError,
  phoneRateLimitError,
} from "../services/retail/onlineOrderPhoneVerification";
import { requestCatalogOrderPhoneCode, reserveCatalogOnlineOrder } from "../services/retail/sharedCatalogOrderActions";
import { catalogOrderingEnabled, publicCheckoutInput } from "../services/retail/catalogCheckout";
import { rateLimit } from "express-rate-limit";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../services/security/databaseScopeRuntimeContext";
import { catalogCompany } from "../services/retail/catalogLink";
import { readSharedRetailCatalog, readSharedRetailCatalogPhoto } from "../services/retail/sharedRetailCatalog";

export function registerSharedRetailCatalog(app: Express, sendCode = sendOrderPhoneCode) {
  const limit = rateLimit({ windowMs: 60_000, limit: 180, legacyHeaders: false, standardHeaders: true });
  app.get("/shared-stock/data", limit, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    const key = req.get("X-Catalog-Key") ?? "";
    res.vary("X-Catalog-Key");
    const companyId = catalogCompany(key, process.env.SESSION_SECRET);
    if (!companyId) return res.sendStatus(403);
    return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
      try {
        if (req.query.photo !== undefined) {
          const variant = Number(req.query.photo);
          if (!Number.isInteger(variant) || variant < 1 || variant > 2147483647) return res.sendStatus(404);
          const photo = await readSharedRetailCatalogPhoto(companyId, variant, req.query.view === "detail");
          if (!photo) return res.sendStatus(404);
          // Cache only the authorized image, never inventory or checkout data.
          // A cached image must not outlive the signed link.
          const seconds = Math.max(0, Math.min(3600, Math.floor((Number(key.split(".")[1]) - Date.now()) / 1000)));
          if (photo.cacheable && seconds > 0) res.set("Cache-Control", `private, max-age=${seconds}`);
          return res.type(photo.type).send(photo.bytes);
        }
        const orderingEnabled = catalogOrderingEnabled(companyId);
        res.set("X-Catalog-Ordering", orderingEnabled ? "enabled" : "disabled");
        return res.json(await readSharedRetailCatalog(companyId, orderingEnabled));
      } catch {
        return res.sendStatus(503);
      }
    });
  });
  const orderLimit = rateLimit({ windowMs: 60_000, limit: 12, legacyHeaders: false, standardHeaders: true });
  app.post("/shared-stock/data", orderLimit, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    const companyId = catalogCompany(req.get("X-Catalog-Key") ?? "", process.env.SESSION_SECRET);
    if (!companyId) return res.sendStatus(403);
    if (!catalogOrderingEnabled(companyId)) return res.sendStatus(404);
    if (!req.is("application/json")) return res.sendStatus(415);
    try {
      const config = otpConfiguration();
      if (!config) return res.sendStatus(404);
      return await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
        if (req.body?.action === "request-code") {
          const input = phoneChallengeInput.parse(req.body);
          const accepted = await requestCatalogOrderPhoneCode(companyId, input, config.secret, (phone, code) =>
            sendCode(phone, code, config.instanceId)
          );
          return res
            .status(accepted ? 202 : 503)
            .json({ code: accepted ? "CODE_REQUESTED" : "CODE_DELIVERY_UNCONFIRMED" });
        }
        const { otp, ...body } = req.body ?? {};
        const input = publicCheckoutInput.parse(body);
        if (!verificationCode.safeParse(otp).success)
          return res.status(401).json({ code: "PHONE_VERIFICATION_REQUIRED" });
        const receipt = await reserveCatalogOnlineOrder(companyId, input, otp, config.secret);
        return res.status(200).json(receipt);
      });
    } catch (error) {
      const hasPhoneVerificationRequired = () => error instanceof Error && error.message === phoneVerificationError;
      if (hasPhoneVerificationRequired()) return res.status(401).json({ code: "PHONE_VERIFICATION_REQUIRED" });
      const hasPhoneVerificationRateLimit = () => error instanceof Error && error.message === phoneRateLimitError;
      if (hasPhoneVerificationRateLimit()) return res.status(429).json({ code: "PHONE_VERIFICATION_RATE_LIMIT" });
      if (error instanceof ZodError) return res.status(400).json({ code: "INVALID_ORDER" });
      if (
        error instanceof Error &&
        ["Insufficient available stock", "Pending order already exists", "Order request conflict"].includes(
          error.message
        )
      ) {
        return res.status(409).json({ code: "ORDER_CONFLICT", message: error.message });
      }
      return res.status(503).json({ code: "ORDER_UNAVAILABLE" });
    }
  });
}
