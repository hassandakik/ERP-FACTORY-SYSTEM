import { db } from "../../db";
import { systemSettings } from "@shared/schema";
import { eq } from "drizzle-orm";

export async function loadGithubSettings() {
  const [urlRow, tokenRow] = await Promise.all([
    db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, "github_repo_url"))
      .limit(1),
    db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, "github_token"))
      .limit(1),
  ]);

  const baseUrl = urlRow[0]?.value ?? "";
  const hasToken = !!tokenRow[0]?.value;

  // Strip any embedded token from URL before returning (never expose token)
  const safeUrl = baseUrl.replace(/https?:\/\/[^@]+@/, "https://");
  return { repoUrl: safeUrl, hasToken, configured: !!baseUrl };
}
