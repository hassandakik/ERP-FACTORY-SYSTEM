// Extracted from ./runChatWithProviders.ts
import { getErrorMessage, getErrorStack } from "./lib/httpHandlers";
import { logger } from "./lib/logger";
import { getAvailableProviders } from "./chat/aiProviders";

export function chatProviderFailure(error: unknown) {
  logger.error("[ChatService] ERROR:", { error: getErrorMessage(error) });
  logger.error("[ChatService] Stack:", { error: getErrorStack(error) });
  if (
    getErrorMessage(error)?.includes("API_KEY") ||
    getErrorMessage(error)?.includes("API key") ||
    getErrorMessage(error)?.includes("not configured")
  ) {
    return {
      response: "Invalid or missing API key. Please check your AI provider configuration in Settings.",
      suggestions: [],
    };
  }
  if (
    getErrorMessage(error)?.includes("quota") ||
    getErrorMessage(error)?.includes("rate limit") ||
    getErrorMessage(error)?.includes("429")
  ) {
    const available = getAvailableProviders();
    return {
      response: `API quota exceeded. ${available.length > 1 ? "Trying fallback providers also failed. " : ""}Please try again later or add additional AI provider keys in your environment.`,
      suggestions: [],
    };
  }
  // Catch-all: return a friendly inline error so the route always returns 200
  return {
    response: `Sorry, something went wrong while processing your request. (${getErrorMessage(error) || "Unknown error"})`,
    suggestions: [],
  };
}
