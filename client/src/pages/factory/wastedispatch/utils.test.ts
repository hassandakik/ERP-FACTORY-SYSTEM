import { afterEach, describe, expect, it } from "vitest";

import { resetFormatSettings, setFormatSettings } from "@/lib/format/formatSettings";

import { fmt, fmtKg } from "./utils";

afterEach(() => resetFormatSettings());

describe("waste dispatch formatters", () => {
  it("keeps the English USD output of the old Intl code", () => {
    expect(fmt(0)).toBe("$0");
    expect(fmt(1234)).toBe("$1,234");
    expect(fmt(1234.5)).toBe("$1,234.50");
    expect(fmt(0.005)).toBe("$0.01");
    expect(fmt(-12.3)).toBe("$-12.30");
    expect(fmtKg(1500)).toBe("1,500.0");
  });

  it("follows the user's language for separators", () => {
    setFormatSettings({ language: "fr" });
    expect(fmt(1234.5)).toBe("$1 234,50");
    expect(fmtKg(1500)).toBe("1 500,0");
  });
});
