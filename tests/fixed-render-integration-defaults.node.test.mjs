import { test } from "node:test";
import assert from "node:assert/strict";
import { fixedRenderIntegrationValue as value } from "../server/config/fixedRenderIntegrationDefaults.ts";

const hmd = {
  NODE_ENV: "production",
  RENDER: "true",
  RENDER_SERVICE_ID: "srv-d6kibgtactks739u7vl0",
};
const expected = {
  GREEN_API_POS_INSTANCE_ID: "7107601769",
  GREEN_API_POS_API_URL: "https://7107.api.greenapi.com",
  GREEN_API_POS_MEDIA_URL: "https://7107.api.greenapi.com",
  TRAINING_MEDIA_PROVIDER: "vercel",
  TRAINING_MEDIA_GATEWAY_URL: "https://erp-training-storage-access.vercel.app",
};

test("HMD production defaults preserve all five existing settings", () => {
  for (const [key, configured] of Object.entries(expected)) assert.equal(value(key, hmd), configured);
});
test("other services, development and pull request previews have no defaults", () => {
  for (const env of [{}, {...hmd, RENDER_SERVICE_ID: "srv-other"}, {...hmd, NODE_ENV: "development"}, {...hmd, RENDER: undefined}, {...hmd, IS_PULL_REQUEST: "true"}]) {
    for (const key of Object.keys(expected)) assert.equal(value(key, env), undefined);
  }
});
test("explicit overrides win, including empty strings and outside Render", () => {
  for (const key of Object.keys(expected)) {
    assert.equal(value(key, {...hmd, [key]: "override"}), "override");
    assert.equal(value(key, {...hmd, [key]: ""}), "");
    assert.equal(value(key, {[key]: "override"}), "override");
  }
});
test("a replacement POS instance never inherits HMD dedicated hosts", () => {
  const env = {...hmd, GREEN_API_POS_INSTANCE_ID: "999999"};
  assert.equal(value("GREEN_API_POS_API_URL", env), undefined);
  assert.equal(value("GREEN_API_POS_MEDIA_URL", env), undefined);
  assert.equal(value("GREEN_API_POS_API_URL", {...env, GREEN_API_POS_API_URL: "https://api.greenapi.com"}), "https://api.greenapi.com");
});
test("other training providers do not inherit the HMD gateway", () => {
  assert.equal(value("TRAINING_MEDIA_GATEWAY_URL", {...hmd, TRAINING_MEDIA_PROVIDER: "static"}), undefined);
});
