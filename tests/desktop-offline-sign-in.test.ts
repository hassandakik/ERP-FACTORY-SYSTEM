/**
 * The offline copy signs in with the person's ordinary sign-in in the window
 * (desktop/offline/signInWatch.js), and only once the cloud accepted it.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { watchSignIn } = require("../desktop/offline/signInWatch.js");
const { hasRoomForCopy } = require("../desktop/offline/diskSpace.js");

type Listener = (details: Record<string, unknown>, answer?: (value: unknown) => void) => void;

function fixture() {
  const on: Record<string, Listener> = {};
  const signedIn: unknown[] = [];
  const keep = (name: string) => (filter: { urls: string[] }, listener: Listener) => {
    expect(filter.urls).toEqual(["https://cloud.example/api/auth/login"]);
    on[name] = listener;
  };
  watchSignIn({
    webRequest: { onBeforeRequest: keep("before"), onCompleted: keep("done"), onErrorOccurred: keep("failed") },
    cloudUrl: "https://cloud.example",
    onSignIn: (given: unknown) => signedIn.push(given),
  });
  const send = (id: number, body: string, method = "POST") => {
    const answers: unknown[] = [];
    on.before({ id, method, uploadData: [{ bytes: Buffer.from(body) }] }, (value) => answers.push(value));
    expect(answers).toEqual([{}]);
  };
  return { on, signedIn, send };
}

const RANA = { username: "rana", password: "pass-1" };

describe("the offline copy signs in with the ordinary sign-in", () => {
  it("passes on a sign-in the cloud accepted, once", () => {
    const { on, signedIn, send } = fixture();
    send(1, JSON.stringify(RANA));
    expect(signedIn).toEqual([]);
    on.done({ id: 1, statusCode: 200 });
    on.done({ id: 1, statusCode: 200 });
    expect(signedIn).toEqual([RANA]);
  });

  it("forgets a refused, failed or unreadable one", () => {
    const { on, signedIn, send } = fixture();
    send(1, JSON.stringify(RANA));
    on.done({ id: 1, statusCode: 401 });
    send(2, JSON.stringify(RANA));
    on.failed({ id: 2 });
    on.done({ id: 2, statusCode: 200 });
    send(3, "not json");
    on.done({ id: 3, statusCode: 200 });
    expect(signedIn).toEqual([]);
  });
});

describe("room for the copy", () => {
  const disk = (gigabytes: number) => () => ({ bavail: gigabytes * 1024, bsize: 1024 ** 2 });
  it("starts a first copy only with 10 GB free", () => {
    expect(hasRoomForCopy("/nowhere/pc-database", disk(9))).toBe(false);
    expect(hasRoomForCopy("/nowhere/pc-database", disk(11))).toBe(true);
  });
});
