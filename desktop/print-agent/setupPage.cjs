// The local setup page and its actions. Only the page itself (same origin and
// its one-time value) may use them, and it can print nothing but bundled samples.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { fail, isFormat } = require("./labels.cjs");

const random = () => crypto.randomBytes(32).toString("hex");

/** Short-lived single-use code with a limited number of attempts. */
function createPairingCode(now) {
  let code,
    expires = 0,
    attempts = 0;
  return {
    issue: () => {
      code = String(crypto.randomInt(10000000, 100000000));
      expires = now() + 180000;
      attempts = 0;
      return code;
    },
    use: (value) => {
      if (!code || now() >= expires || attempts >= 5) throw fail(403, "Generate a new pairing code.");
      attempts++;
      if (typeof value !== "string" || value !== code) throw fail(403, "Incorrect pairing code.");
      code = undefined;
    },
    clear: () => {
      code = undefined;
    },
  };
}

function setupHtml(nonce, version) {
  return fs
    .readFileSync(path.join(__dirname, "setup.html"), "utf8")
    .replaceAll("NONCE_TAG", nonce)
    .replaceAll("VERSION_TAG", version);
}

function sampleJob({ format, paper, sticker, id }) {
  const named = [paper, sticker].every((name) => typeof name === "string" && name);
  if (!isFormat(format) || !named || paper === sticker)
    throw fail(400, "Choose a format and two different printers.");
  const names = format === "A5" ? ["A5", "A5-back"] : [format];
  return {
    id,
    format,
    printer: format === "sticker" ? sticker : paper,
    pages: names.map((name) => fs.readFileSync(path.join(__dirname, "samples", name + ".png"), "base64")),
  };
}

function createSetupActions({ state, save, backend, jobs, pairing }) {
  return {
    printers: async () => ({ printers: await backend.printers() }),
    sample: async (data) => {
      const job = sampleJob(data);
      const { paper, sticker } = data;
      const installed = await backend.printers();
      if (![paper, sticker].every((name) => installed.some((p) => p.name === name)))
        throw fail(400, "Refresh the installed printers.");
      return jobs.enqueue(job, { id: "local-sample", paper, sticker }, () => true);
    },
    code: async () => ({ code: pairing.issue() }),
    revoke: async () => {
      if (jobs.active()) throw fail(409, "Wait for active jobs before disconnecting.");
      state.pairs = {};
      pairing.clear();
      save();
      return { message: "All browsers disconnected." };
    },
  };
}

module.exports = { createPairingCode, createSetupActions, random, setupHtml };
