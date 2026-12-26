// Durable journal and one-at-a-time queue. A job ID is saved before anything is
// sent to a printer, so a restart or a repeated request never prints twice.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { fail, validatePages } = require("./labels.cjs");

const JOB_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const KEEP_FINISHED_MS = 30 * 86400000;
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const publicJob = (j) => ({ id: j.id, state: j.state, message: j.message });
const assigned = (format, pair) => (format === "sticker" ? pair.sticker : pair.paper);

function recoverInterrupted(jobs) {
  for (const job of Object.values(jobs)) {
    if (job.state === "queued") {
      job.state = "rejected";
      job.message = "Agent restarted before submission.";
    }
    if (job.state === "submitting") {
      job.state = "uncertain";
      job.message = "Agent restarted during submission; inspect printer queue.";
    }
  }
}

function openState(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { pairs: {}, jobs: {} };
  function save() {
    const tmp = file + ".tmp";
    const fd = fs.openSync(tmp, "w", 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(state));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  }
  recoverInterrupted(state.jobs);
  save();
  return { state, save };
}

// Keep a bounded durable journal; never evict unresolved jobs.
function reserveJob({ state, save, now }, job) {
  for (const [id, old] of Object.entries(state.jobs))
    if (["submitted", "rejected"].includes(old.state) && now() - old.created > KEEP_FINISHED_MS)
      delete state.jobs[id];
  if (Object.keys(state.jobs).length >= 100000) throw fail(503, "Print journal is full; contact administrator.");
  state.jobs[job.id] = job;
  try {
    save();
  } catch (e) {
    delete state.jobs[job.id];
    throw e;
  }
}

async function submitJob({ backend, save }, job, pages, mayPrint) {
  if (!mayPrint()) throw Error("Printer assignment changed before submission.");
  const { format, printer } = job;
  if (!(await backend.printers()).some((p) => p.name === printer)) throw Error("Assigned printer is unavailable.");
  await backend.print({ format, printer, pages }, () => {
    job.state = "submitting";
    job.message = "Submitting to printer";
    save();
  });
  if (job.state !== "submitting") throw Error("Printer backend did not acknowledge submission start.");
  job.state = "submitted";
  job.message = "Accepted by printer spooler; check physical output.";
}

/** Settles the job and records the outcome. It never throws, so the queue always moves on. */
async function settleJob(context, job, pages, mayPrint) {
  try {
    await submitJob(context, job, pages, mayPrint);
  } catch (e) {
    job.state = job.state === "submitting" ? "uncertain" : "rejected";
    job.message = String(e.message || "Printing failed").slice(0, 300);
  }
  try {
    context.save();
  } catch {
    job.state = "uncertain";
    job.message = "Could not persist result; check printer queue.";
  }
}

function createJobs(context) {
  const { state, now } = context;
  let active = 0,
    updating = false,
    queue = Promise.resolve();

  function assertAccepting() {
    if (updating) throw fail(503, "Agent is restarting for a verified update.");
    if (active >= 4) throw fail(429, "Print queue is full. Try again after it clears.");
  }

  function enqueue({ id, format, printer, pages }, pair, authorized) {
    if (typeof id !== "string" || !JOB_ID.test(id) || typeof printer !== "string") throw fail(400, "Invalid job.");
    validatePages(format, pages);
    const digest = hash(JSON.stringify([format, printer, pages]));
    const existing = state.jobs[id];
    if (existing) {
      if (existing.owner !== pair.id || existing.digest !== digest) throw fail(409, "Job ID already reserved.");
      return publicJob(existing);
    }
    const mayPrint = () => authorized() && printer === assigned(format, pair);
    if (!mayPrint()) throw fail(409, "Printer assignment changed.");
    assertAccepting();
    const job = { id, owner: pair.id, digest, format, printer, state: "queued", message: "Queued", created: now() };
    reserveJob(context, job);
    active++;
    queue = queue.then(async () => {
      await settleJob(context, job, pages, mayPrint);
      active--;
      return publicJob(job);
    });
    return queue;
  }

  return {
    enqueue,
    find: (id, owner) => {
      const job = state.jobs[id];
      if (!job || job.owner !== owner) throw fail(404, "Unknown job.");
      return publicJob(job);
    },
    active: () => active,
    isIdle: () => active === 0 && !updating,
    beginUpdate: () => {
      if (active || updating) return false;
      updating = true;
      return true;
    },
    cancelUpdate: () => {
      updating = false;
    },
  };
}

module.exports = { createJobs, hash, openState };
