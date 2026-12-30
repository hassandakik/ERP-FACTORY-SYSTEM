/**
 * The offline copy signs in with the person's ordinary sign-in in the window
 * (desktop/offline/signInWatch.js), and only once the cloud accepted it.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const Module = require("node:module") as { _load: (request: string, ...rest: unknown[]) => unknown };

/** The app's files need Electron only for the PC's folders, here one that does not exist. */
const ELECTRON = { app: { getPath: () => "/nowhere" } };

function loadWithoutElectron(file: string) {
  const load = Module._load;
  Module._load = (request, ...rest) => (request === "electron" ? ELECTRON : load(request, ...rest));
  try {
    return require(file);
  } finally {
    Module._load = load;
  }
}

const { watchSignIn } = require("../desktop/offline/signInWatch.js");
const { hasRoomForCopy } = loadWithoutElectron("../desktop/offline/diskSpace.js");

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

describe("asking for a sign-in", () => {
  const { createCloudSignIn } = loadWithoutElectron("../desktop/offline/cloudSignIn.js");
  const start = (config: object, connected = false) => {
    const saved: object[] = [];
    const signIn = createCloudSignIn({
      config: { enabled: true, signIn: null, ...config },
      saveSettings: (changes: object) => saved.push(changes),
      connected: () => connected,
    });
    return { signIn, saved };
  };

  it("asks once on a new PC, and never on one that is signed in or keeps no copy", () => {
    const { signIn, saved } = start({});
    expect([signIn.takeRequest(), signIn.takeRequest()]).toEqual([true, false]);
    expect(saved).toEqual([{ signIn: "asked" }]);
    expect(start({}, true).signIn.takeRequest()).toBe(false);
    expect(start({ enabled: false }).signIn.takeRequest()).toBe(false);
  });

  it("asks at the next start after the cloud ended the sign-in, but not at every start", () => {
    const { signIn, saved } = start({ signIn: "ok" }, true);
    signIn.take({ event: "status", needsLogin: true });
    expect(saved).toEqual([{ signIn: "needed" }]);
    expect(start({ signIn: "needed" }, true).signIn.takeRequest()).toBe(true);
    const asked = start({ signIn: "asked" }, true);
    asked.signIn.take({ event: "status", needsLogin: true });
    expect(asked.saved).toEqual([]);
  });
});

describe("what the sync process reported", () => {
  it("drops an old problem as soon as the first copy moves on", () => {
    const { createSyncState } = require("../desktop/offline/syncState.js");
    const sync = createSyncState();
    sync.take({ event: "error", code: "PC_SYNC_CLOUD_REFUSED" });
    expect(sync.problem()).toBe("PC_SYNC_CLOUD_REFUSED");
    sync.take({ event: "progress", done: 3, total: 9 });
    expect([sync.problem(), sync.progress()]).toEqual([null, { event: "progress", done: 3, total: 9 }]);
    sync.take({ event: "status", copyComplete: true, report: {} });
    expect(sync.progress()).toBeNull();
  });
});

describe("room for the copy", () => {
  const disk = (gigabytes: number) => () => ({ bavail: gigabytes * 1024, bsize: 1024 ** 2 });
  it("starts a first copy only with 10 GB free", () => {
    expect(hasRoomForCopy(disk(9))).toBe(false);
    expect(hasRoomForCopy(disk(11))).toBe(true);
  });
});
