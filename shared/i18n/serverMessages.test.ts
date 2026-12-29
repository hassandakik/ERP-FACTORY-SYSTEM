import { describe, expect, it } from "vitest";
import {
  SERVER_MESSAGES,
  apiError,
  formatServerMessage,
  isServerMessageCode,
  localizeApiErrorMessage,
} from "./serverMessages";

describe("server message-code catalogue", () => {
  it("has a non-empty English, Arabic and French text for every code", () => {
    for (const [code, entry] of Object.entries(SERVER_MESSAGES)) {
      for (const language of ["en", "ar", "fr"] as const) {
        expect(entry[language].trim(), `${code}.${language}`).not.toBe("");
      }
      expect(entry.ar, code).toMatch(/[؀-ۿ]/);
    }
  });

  it("builds { code, message } bodies with the English text routes sent before codes", () => {
    expect(apiError("AUTH_REQUIRED")).toEqual({ code: "AUTH_REQUIRED", message: "Unauthorized" });
    expect(apiError("INVALID_LOCATION_ID")).toEqual({ code: "INVALID_LOCATION_ID", message: "Invalid location ID" });
    expect(formatServerMessage("PROFORMA_NOT_FOUND", "fr")).toBe("Proforma introuvable.");
  });

  it("localizes only known codes whose English is the catalogue's", () => {
    expect(isServerMessageCode("STALE_DOCUMENT")).toBe(true);
    expect(isServerMessageCode("toString")).toBe(false);
    expect(localizeApiErrorMessage(apiError("ROLE_FORBIDDEN"), "ar")).toBe(SERVER_MESSAGES.ROLE_FORBIDDEN.ar);
    expect(localizeApiErrorMessage(apiError("ROLE_FORBIDDEN"), "en")).toBe("Forbidden");
    expect(localizeApiErrorMessage({ code: "ROLE_FORBIDDEN", message: "Owner only" }, "ar")).toBe("Owner only");
    expect(localizeApiErrorMessage({ code: "SOMETHING_ELSE", message: "Kept" }, "fr")).toBe("Kept");
    expect(localizeApiErrorMessage({}, "fr")).toBeNull();
    expect(localizeApiErrorMessage({ code: "OFFLINE_PC_LOCAL_READ_ONLY" }, "en")).toContain("only be done online");
  });
});
