import { describe, expect, it } from "vitest";
import { salaryZmwToUsd } from "../server/routes/employee/employeeSalaryCurrency";
describe("Kwacha salary entry", () => {
  it("converts Kwacha salary to USD once", () => {
    expect(salaryZmwToUsd("2150", "21.5")).toBe("100.00");
    expect(salaryZmwToUsd("0", "21.5")).toBe("0.00");
  });
  it("rejects invalid native amounts and rates", () => {
    expect(() => salaryZmwToUsd("-100", "21.5")).toThrow();
    expect(() => salaryZmwToUsd("10.001", "21.5")).toThrow();
    expect(() => salaryZmwToUsd("100", "0")).toThrow();
  });
});
