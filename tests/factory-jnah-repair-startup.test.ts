import { beforeEach, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({ query: vi.fn(), repair: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("../server/db", () => ({ pool: { query: f.query } }));
vi.mock("../server/lib/logger", () => ({ logger: { info: f.info, error: f.error } }));
vi.mock("../server/services/factory/jnahDispatch27Repair", () => ({
  JNAH27_REPAIR_CONFIRMATION: "FACTORY12_ORDER259_TRIP27_REV1_USD520",
  runJnahDispatch27Repair: f.repair,
}));
import { maybeRunJnahDispatch27RepairFromEnv } from "../server/services/factory/jnahDispatch27RepairStartup";

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.stubEnv("FACTORY_JNAH27_REPAIR_MODE", "");
  vi.stubEnv("RENDER_SERVICE_ID", "srv-d6kibgtactks739u7vl0");
  vi.stubEnv("FACTORY_JNAH27_REPAIR_CONFIRMATION", "FACTORY12_ORDER259_TRIP27_REV1_USD520");
  f.query.mockResolvedValue({ rows: [{ name: "erp_db_qscj_64lv_e7rz_8744_2lm3" }] });
  f.repair.mockResolvedValue({ result: { status: "APPLIED", customerTotal: "4846.85" } });
});

describe("scoped Dispatch #27 maintenance activation", () => {
  it("is inactive without an explicit mode", async () => {
    await maybeRunJnahDispatch27RepairFromEnv();
    expect(f.query).not.toHaveBeenCalled();
    expect(f.repair).not.toHaveBeenCalled();
  });
  it("refuses a different service before opening a database operation", async () => {
    vi.stubEnv("FACTORY_JNAH27_REPAIR_MODE", "apply");
    vi.stubEnv("RENDER_SERVICE_ID", "another-service");
    await maybeRunJnahDispatch27RepairFromEnv();
    expect(f.query).not.toHaveBeenCalled();
    expect(f.repair).not.toHaveBeenCalled();
  });
  it("refuses a different database", async () => {
    vi.stubEnv("FACTORY_JNAH27_REPAIR_MODE", "apply");
    f.query.mockResolvedValue({ rows: [{ name: "another_database" }] });
    await maybeRunJnahDispatch27RepairFromEnv();
    expect(f.repair).not.toHaveBeenCalled();
  });
  it("requires the exact apply confirmation", async () => {
    vi.stubEnv("FACTORY_JNAH27_REPAIR_MODE", "apply");
    vi.stubEnv("FACTORY_JNAH27_REPAIR_CONFIRMATION", "yes");
    await maybeRunJnahDispatch27RepairFromEnv();
    expect(f.repair).not.toHaveBeenCalled();
  });
  it("passes preflight through as read-only", async () => {
    vi.stubEnv("FACTORY_JNAH27_REPAIR_MODE", "preflight");
    await maybeRunJnahDispatch27RepairFromEnv();
    expect(f.repair).toHaveBeenCalledWith(expect.objectContaining({ apply: false }));
  });
  it("runs the opted-in repair only on the bound service and database", async () => {
    vi.stubEnv("FACTORY_JNAH27_REPAIR_MODE", "apply");
    await maybeRunJnahDispatch27RepairFromEnv();
    expect(f.repair).toHaveBeenCalledOnce();
    expect(f.repair).toHaveBeenCalledWith({ apply: true, confirmation: "FACTORY12_ORDER259_TRIP27_REV1_USD520" });
  });
  it("reports a repair failure without retrying or taking the server offline", async () => {
    vi.stubEnv("FACTORY_JNAH27_REPAIR_MODE", "apply");
    f.repair.mockRejectedValue(new Error("baseline changed"));
    await expect(maybeRunJnahDispatch27RepairFromEnv()).resolves.toBeUndefined();
    expect(f.repair).toHaveBeenCalledOnce();
    expect(f.error).toHaveBeenCalledWith("JNAH27_REPAIR_REQUIRES_REVIEW", { mode: "apply", error: "baseline changed" });
  });
});
