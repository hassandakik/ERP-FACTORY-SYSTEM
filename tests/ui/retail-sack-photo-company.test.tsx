import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  _testOnly_resetCompanyCacheScope,
  activateCompanyCacheScope,
  beginCompanyCacheTransition,
  rememberVerifiedServerCompanyRevision,
} from "../../client/src/lib/companyCacheScope";
import { uploadRetailPhoto } from "../../client/src/pages/retail/retailPhotoUpload";

const photo = () => new File(["photo"], "shirt.jpg", { type: "image/jpeg" });
const result = () => new Response(JSON.stringify({ id: 19 }), { status: 201 });
function selectCompany(id: number) {
  activateCompanyCacheScope(id);
  rememberVerifiedServerCompanyRevision(id, "rev-" + id);
}
beforeEach(() => {
  _testOnly_resetCompanyCacheScope();
  selectCompany(11);
});
afterEach(() => {
  vi.unstubAllGlobals();
  _testOnly_resetCompanyCacheScope();
});

it("sends the retail photo with the selected company's verified revision", async () => {
  const send = vi.fn().mockResolvedValue(result());
  vi.stubGlobal("fetch", send);
  await expect(uploadRetailPhoto(photo())).resolves.toBe("/api/retail/media/19");
  expect(send).toHaveBeenCalledTimes(1);
  const [url, options] = send.mock.calls[0];
  expect(url).toBe("/api/files/upload");
  expect(options.headers.get("X-Expected-Company-Id")).toBe("11");
  expect(options.headers.get("X-Expected-Company-Revision")).toBe("rev-11");
});

it("discards a pending photo when its original company changes during compression", async () => {
  const bitmap = Promise.withResolvers<{ width: number; height: number; close: () => void }>();
  vi.stubGlobal("createImageBitmap", () => bitmap.promise);
  const send = vi.fn().mockResolvedValue(result());
  vi.stubGlobal("fetch", send);
  const upload = uploadRetailPhoto(photo());
  beginCompanyCacheTransition();
  selectCompany(22);
  bitmap.resolve({ width: 32, height: 32, close: vi.fn() });
  await expect(upload).rejects.toMatchObject({ name: "AbortError" });
  expect(send).not.toHaveBeenCalled();
});

it("discards the returned photo URL after switching away and back to the same company", async () => {
  const response = Promise.withResolvers<Response>();
  const send = vi.fn(() => response.promise);
  vi.stubGlobal("fetch", send);
  const upload = uploadRetailPhoto(photo());
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  beginCompanyCacheTransition();
  selectCompany(22);
  beginCompanyCacheTransition();
  selectCompany(11);
  response.resolve(result());
  await expect(upload).rejects.toMatchObject({ name: "AbortError" });
});
