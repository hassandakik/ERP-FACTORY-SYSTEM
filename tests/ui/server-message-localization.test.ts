/**
 * A coded API error ({ code, params, message }, shared/i18n/serverMessages.ts)
 * reaches the user in the interface language; an uncoded error, or a coded
 * one whose English the route customised, keeps the server's own message.
 */
import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { resetInterfaceLanguage, setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { SERVER_MESSAGES, apiError } from "@shared/i18n/serverMessages";

function errorResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function thrown(response: Response): Promise<Error & { code?: unknown; serverMessage?: unknown }> {
  try {
    await throwIfResNotOk(response);
  } catch (error) {
    return error as Error & { code?: unknown; serverMessage?: unknown };
  }
  throw new Error("expected throwIfResNotOk to throw");
}

afterEach(() => resetInterfaceLanguage());

describe("server error messages in the interface language", () => {
  it("shows a coded 409 in Arabic and French and keeps the English for logs", async () => {
    setInterfaceLanguage("ar");
    const arabic = await thrown(errorResponse(apiError("STALE_DOCUMENT"), 409));
    expect(arabic.message).toBe(SERVER_MESSAGES.STALE_DOCUMENT.ar);
    expect(arabic.code).toBe("STALE_DOCUMENT");
    expect(arabic.serverMessage).toBe(SERVER_MESSAGES.STALE_DOCUMENT.en);

    setInterfaceLanguage("fr");
    const french = await thrown(errorResponse(apiError("ROLE_FORBIDDEN"), 403));
    expect(french.message).toBe("Vous n’avez pas l’autorisation d’effectuer cette action.");
  });

  it("keeps English for English users and the server's text for uncoded or customised errors", async () => {
    setInterfaceLanguage("en");
    expect((await thrown(errorResponse(apiError("ROLE_FORBIDDEN"), 403))).message).toBe("Forbidden");

    setInterfaceLanguage("ar");
    expect((await thrown(errorResponse({ message: "No fields to update" }, 400))).message).toBe("No fields to update");
    const customised = { code: "ROLE_FORBIDDEN", message: "Only the owner can close the year" };
    expect((await thrown(errorResponse(customised, 403))).message).toBe("Only the owner can close the year");
  });
});
