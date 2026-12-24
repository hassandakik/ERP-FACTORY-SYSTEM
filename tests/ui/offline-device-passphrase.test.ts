/** The preview phone's own offline passphrase: made once, sealed with the device key, unreadable by anyone else. */
import { beforeEach, describe, expect, it } from "vitest";
import { enrolledDevicePassphrase, syntheticPreviewDevicePassphrase } from "@/lib/offline/syntheticPreviewDevice";
import { installMemoryOfflineDb } from "./offline/memoryOfflineDb";

const actor = { companyId: 7, userId: "u-1" };
const KEY = 'erp:synthetic-preview-device-vault:[7,"u-1"]';

beforeEach(() => {
  localStorage.clear();
  installMemoryOfflineDb();
});

describe("preview device passphrase", () => {
  it("is created once and read back on the same device", async () => {
    expect(await syntheticPreviewDevicePassphrase(actor)).toBeNull();
    const made = await enrolledDevicePassphrase(actor);
    expect(made.length).toBeGreaterThanOrEqual(32);
    expect(localStorage.getItem(KEY)).not.toContain(made);
    expect(await syntheticPreviewDevicePassphrase(actor)).toBe(made);
    expect(await enrolledDevicePassphrase(actor)).toBe(made);
  });

  it("cannot be read by another user, or once damaged", async () => {
    await enrolledDevicePassphrase(actor);
    const sealed = String(localStorage.getItem(KEY));
    localStorage.setItem('erp:synthetic-preview-device-vault:[7,"u-2"]', sealed);
    expect(await syntheticPreviewDevicePassphrase({ ...actor, userId: "u-2" })).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(sealed), version: 2 }));
    expect(await syntheticPreviewDevicePassphrase(actor)).toBeNull();
    localStorage.setItem(KEY, "not json");
    expect(await syntheticPreviewDevicePassphrase(actor)).toBeNull();
  });
});
