import { describe, expect, it, vi } from "vitest";
import { recoverDeploymentRead } from "@/lib/deploymentReadRecovery";

const gateway = (status = 502) =>
  new Response("<html>Bad Gateway</html>", {
    status,
    headers: { "Content-Type": "text/html" },
  });
const ok = () => new Response("report");
const delay = async () => undefined;

describe("deployment read recovery", () => {
  it("retries a GET export through a sequence of gateway errors", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(gateway())
      .mockResolvedValueOnce(gateway(503))
      .mockResolvedValueOnce(ok());
    const result = await recoverDeploymentRead({ send, method: "GET", pathname: "/api/export", delay });
    expect(await result.text()).toBe("report");
    expect(send).toHaveBeenCalledTimes(3);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("never replays a %s", async (method) => {
    const send = vi.fn(async () => gateway());
    expect((await recoverDeploymentRead({ send, method, pathname: "/api/vouchers", delay })).status).toBe(502);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 429, 500, 503])("returns JSON application errors unchanged (%s)", async (status) => {
    const response = new Response(JSON.stringify({ message: "Unavailable" }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
    const send = vi.fn(async () => response);
    expect(await recoverDeploymentRead({ send, method: "GET", pathname: "/api/accounts", delay })).toBe(response);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("bounds the number of retries", async () => {
    const send = vi.fn(async () => gateway(504));
    expect((await recoverDeploymentRead({ send, method: "GET", pathname: "/api/accounts", delay })).status).toBe(504);
    expect(send).toHaveBeenCalledTimes(6);
  });

  it("stops before replaying a GET after a company change", async () => {
    const send = vi.fn(async () => gateway());
    let changed = false;
    await expect(
      recoverDeploymentRead({
        send,
        method: "GET",
        pathname: "/api/accounts",
        delay: async () => {
          changed = true;
        },
        assertCurrent: () => {
          if (changed) throw new DOMException("Company changed", "AbortError");
        },
      })
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("stops when the caller cancels or the browser goes offline", async () => {
    const send = vi.fn(async () => gateway());
    const controller = new AbortController();
    await expect(
      recoverDeploymentRead({
        send,
        method: "GET",
        pathname: "/api/accounts",
        signal: controller.signal,
        delay: async () => {
          controller.abort();
        },
      })
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(send).toHaveBeenCalledTimes(1);
    const offlineSend = vi.fn(async () => gateway());
    expect(
      (
        await recoverDeploymentRead({
          send: offlineSend,
          method: "GET",
          pathname: "/api/accounts",
          delay,
          online: () => false,
        })
      ).status
    ).toBe(502);
    expect(offlineSend).toHaveBeenCalledTimes(1);
  });
});
