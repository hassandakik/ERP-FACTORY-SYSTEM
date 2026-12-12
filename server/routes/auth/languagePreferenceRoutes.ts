import type { Express } from "express";
import { eq } from "drizzle-orm";
import { APPLICATION_LANGUAGES, parseApplicationLanguage } from "@shared/applicationLanguageContract";
import { userLanguagePreferences } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { z } from "zod";
import { apiError } from "@shared/i18n/serverMessages";

// An unsupported language string still reaches the handler's own message.
const updateLanguagePreferenceInput = {
  query: emptyQuery,
  body: z.strictObject({ preferredLanguage: z.string().optional() }),
} satisfies RequestSchemas;

/** GET /api/language-preference's answer; GET /api/bootstrap reuses it. */
export async function loadLanguagePreference(userId: string) {
  const [row] = await db
    .select({ preferredLanguage: userLanguagePreferences.preferredLanguage })
    .from(userLanguagePreferences)
    .where(eq(userLanguagePreferences.userId, userId))
    .limit(1);
  return { preferredLanguage: parseApplicationLanguage(row?.preferredLanguage) };
}

export function registerLanguagePreferenceRoutes(app: Express) {
  app.get("/api/language-preference", requireAuth, async (req, res) => {
    try {
      if (!req.user) return res.status(401).json(apiError("AUTH_REQUIRED"));
      return res.json(await loadLanguagePreference(req.user.id));
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.put("/api/language-preference", requireAuth, validateRequest(updateLanguagePreferenceInput), async (req, res) => {
    try {
      if (!req.user) return res.status(401).json(apiError("AUTH_REQUIRED"));
      const requestedLanguage = req.body?.preferredLanguage;
      if (!APPLICATION_LANGUAGES.includes(requestedLanguage)) {
        return res.status(400).json({ message: "Invalid application language" });
      }
      const preferredLanguage = parseApplicationLanguage(requestedLanguage);
      await db
        .insert(userLanguagePreferences)
        .values({ userId: req.user.id, preferredLanguage, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: userLanguagePreferences.userId,
          set: { preferredLanguage, updatedAt: new Date() },
        });
      return res.json({ preferredLanguage });
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
