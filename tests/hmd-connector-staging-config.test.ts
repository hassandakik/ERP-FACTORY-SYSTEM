import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { build } from "esbuild";
import type { Response } from "express";
import { readStagingConfig } from "../server/services/hmdConnector/staging/stagingConfig";
import {
  CONSENT_POLICY,
  allowBrowserConsent,
  dropProxyHeaders,
} from "../server/services/hmdConnector/staging/stagingHttp";

const valid = {
  HMD_STAGING_ISSUER: "https://connector.example.invalid",
  HMD_STAGING_STAFF_PASSWORD: "synthetic-staff-password",
  HMD_STAGING_ADMIN_PASSWORD: "synthetic-admin-password",
};

describe("connector test service settings", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DATABASE_URL", "postgres://postgres@127.0.0.1:5432/hmd_connector_staging");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("registers Claude, and ChatGPT only with the callback it shows", () => {
    expect(readStagingConfig(valid).clients).toEqual([
      { type: "public", clientId: "claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"] },
    ]);
    const callback = "https://chatgpt.com/connector/oauth/abc_123";
    expect(readStagingConfig({ ...valid, HMD_STAGING_CHATGPT_CALLBACK_URL: callback }).clients[1]).toEqual({
      type: "public",
      clientId: "chatgpt",
      redirectUris: [callback],
    });
    for (const wrong of [
      "https://chatgpt.com.example.invalid/connector/oauth/a",
      "https://chatgpt.com/connector/oauth/a?next=1",
      "http://chatgpt.com/connector/oauth/a",
    ])
      expect(() => readStagingConfig({ ...valid, HMD_STAGING_CHATGPT_CALLBACK_URL: wrong })).toThrow(
        "staging_chatgpt_callback"
      );
  });

  it("refuses a live process or any database outside this machine", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => readStagingConfig(valid)).toThrow("Isolated test database required");
    vi.stubEnv("NODE_ENV", "test");
    for (const url of ["postgres://u@db.example.invalid/hmd_x", "postgres://u@127.0.0.1/database"]) {
      vi.stubEnv("DATABASE_URL", url);
      expect(() => readStagingConfig(valid)).toThrow("Isolated loopback test database required");
    }
  });

  it("refuses weak or shared passwords and a non-https address", () => {
    expect(() => readStagingConfig({ ...valid, HMD_STAGING_STAFF_PASSWORD: "short" })).toThrow(
      "staging_staff_password"
    );
    expect(() => readStagingConfig({ ...valid, HMD_STAGING_STAFF_PASSWORD: valid.HMD_STAGING_ADMIN_PASSWORD })).toThrow(
      "staging_same_password"
    );
    for (const issuer of ["http://connector.example.invalid", "https://connector.example.invalid/", ""])
      expect(() => readStagingConfig({ ...valid, HMD_STAGING_ISSUER: issuer })).toThrow("staging_issuer");
  });
});

describe("connector test service requests", () => {
  it("drops repeated proxy headers but keeps a header the client repeated", () => {
    const req = {
      rawHeaders: [
        "Host",
        "a",
        "X-Forwarded-For",
        "1",
        "X-Forwarded-For",
        "2",
        "CF-Ray",
        "r",
        "Accept",
        "x",
        "Accept",
        "y",
      ],
    };
    dropProxyHeaders(req, {}, vi.fn());
    expect(req.rawHeaders).toEqual(["Host", "a", "Accept", "x", "Accept", "y"]);
  });

  it("lets a browser submit the consent page and leaves other replies alone", () => {
    const writeHead = vi.fn();
    const consent = { "referrer-policy": "no-referrer", "x-frame-options": "DENY" };
    const res: Pick<Response, "writeHead"> = { writeHead };
    allowBrowserConsent({ method: "GET" }, res, vi.fn());
    res.writeHead(200, consent);
    res.writeHead(400, consent);
    expect(writeHead.mock.calls).toEqual([
      [200, { "referrer-policy": "same-origin", "x-frame-options": "DENY", "content-security-policy": CONSENT_POLICY }],
      [400, consent],
    ]);
    const post: Pick<Response, "writeHead"> = { writeHead };
    allowBrowserConsent({ method: "POST" }, post, vi.fn());
    expect(post.writeHead).toBe(writeHead);
  });

  it("is never part of the live ERP server build", async () => {
    const { metafile } = await build({
      entryPoints: ["server/index.ts"],
      platform: "node",
      packages: "external",
      bundle: true,
      format: "esm",
      outdir: "dist",
      write: false,
      metafile: true,
    });
    const files = Object.keys(metafile.inputs);
    expect(files).toContain("server/index.ts");
    expect(files.filter((file) => file.includes("hmdConnector/staging") || file.includes("connector-staging"))).toEqual(
      []
    );
  });
});
