/**
 * chatbotRoutes: ChatbotStatus endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import {} from "../../chatService";
import { users, systemSettings } from "@shared/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";

// The handler answers its own 400 for a missing or unknown provider.
const updateProviderInput = {
  query: emptyQuery,
  body: z.strictObject({ provider: z.string().optional() }),
} satisfies RequestSchemas;

/** Display name of the selected provider and whether its API key is configured; anything unknown is Gemini. */
function describeProvider(selectedProvider: string): { providerName: string; hasApiKey: boolean } {
  if (selectedProvider === "chatgpt") return { providerName: "OpenAI", hasApiKey: !!process.env.OPENAI_API_KEY };
  if (selectedProvider === "grok") return { providerName: "Grok", hasApiKey: !!process.env.XAI_API_KEY };
  return { providerName: "Gemini", hasApiKey: !!process.env.GEMINI_API_KEY };
}

/**
 * ai_provider is one global system setting shared by every company, so only a
 * Developer may change it (status reports canChangeProvider): a tenant Admin or
 * Owner must not switch the AI vendor that other companies' data goes to.
 */
export function registerChatbotStatusRoutes(app: Express) {
  app.get("/api/chatbot/status", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId;
      const companyId = req.session.currentCompanyId;
      const userRole = req.session.currentRole;

      if (!userId || !companyId) {
        return res.json({ enabled: false });
      }

      // Run both DB queries in parallel — they are independent.
      const [, providerRows] = await Promise.all([
        db.select({ chatbotEnabled: users.chatbotEnabled }).from(users).where(eq(users.id, userId)),
        db
          .select({ value: systemSettings.value })
          .from(systemSettings)
          .where(eq(systemSettings.key, "ai_provider"))
          .limit(1),
      ]);

      // Get selected AI provider and check if its API key is configured
      const providerSetting = providerRows;
      const selectedProvider =
        providerSetting.length > 0 && providerSetting[0].value ? providerSetting[0].value.toLowerCase() : "gemini";
      const { providerName, hasApiKey } = describeProvider(selectedProvider);

      res.set("Cache-Control", "private, max-age=120");
      res.json({
        enabled: true,
        providerName,
        selectedProvider,
        hasApiKey,
        isAdminOrOwner: hasRolePermission(userRole, "company.privileged"),
        canChangeProvider: hasRolePermission(userRole, "system.developer"),
      });
    } catch (error: unknown) {
      sendHttpError(res, error, UNEXPECTED_FAILURE);
    }
  });

  // Send a chat message

  // Update AI provider setting
  app.patch(
    "/api/chatbot/provider",
    requireAuth,
    requireNonPOS,
    validateRequest(updateProviderInput),
    async (req, res) => {
      try {
        const userRole = req.session.currentRole;
        if (!hasRolePermission(userRole, "system.developer")) {
          return res.status(403).json({ message: "Only a Developer can change the AI provider" });
        }

        const { provider } = req.body;
        if (!provider || !["gemini", "chatgpt", "grok"].includes(provider.toLowerCase())) {
          return res.status(400).json({ message: "Invalid provider. Must be gemini, chatgpt, or grok" });
        }

        const normalizedProvider = provider.toLowerCase();

        // Check if setting exists
        const existing = await db.select().from(systemSettings).where(eq(systemSettings.key, "ai_provider")).limit(1);

        if (existing.length > 0) {
          await db
            .update(systemSettings)
            .set({ value: normalizedProvider, updatedAt: new Date() })
            .where(eq(systemSettings.key, "ai_provider"));
        } else {
          await db.insert(systemSettings).values({
            key: "ai_provider",
            value: normalizedProvider,
          });
        }

        res.json({ success: true, provider: normalizedProvider });
      } catch (error: unknown) {
        sendHttpError(res, error, UNEXPECTED_FAILURE);
      }
    }
  );
}
