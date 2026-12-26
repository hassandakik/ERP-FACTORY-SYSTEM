// What a paired ERP browser may do: see and choose printers, print, and unpair.
const { fail } = require("./labels.cjs");
const { hash } = require("./jobs.cjs");
const { random } = require("./setupPage.cjs");

function createErpApi({ state, save, backend, jobs, pairing, version }) {
  function pairBrowser(origin, data) {
    pairing.use(data.code);
    const token = random();
    state.pairs[hash(token)] = { id: random(), origin, paper: "", sticker: "" };
    save();
    return { token };
  }

  function authenticate(origin, authorization) {
    const match = /^Bearer ([a-f0-9]{64})$/.exec(authorization || "");
    const key = match && hash(match[1]);
    const pair = key && state.pairs[key];
    if (!pair || pair.origin !== origin) throw fail(401, "Pair this browser with HMD Print Agent.");
    return { key, pair };
  }

  async function assignPrinters(pair, { paper, sticker }) {
    const printers = await backend.printers();
    const installed = (name) => typeof name === "string" && printers.some((p) => p.name === name);
    if (paper === sticker || !installed(paper) || !installed(sticker))
      throw fail(400, "Choose two different installed printers.");
    pair.paper = paper;
    pair.sticker = sticker;
    save();
    return { paper, sticker };
  }

  const routes = {
    "GET /v1/status": async ({ pair }) => ({
      version,
      printers: await backend.printers(),
      paper: pair.paper,
      sticker: pair.sticker,
      active: jobs.active(),
    }),
    "PUT /v1/settings": async ({ pair }, body) => assignPrinters(pair, await body()),
    "POST /v1/unpair": async ({ key }) => {
      if (jobs.active()) throw fail(409, "Wait for active jobs.");
      delete state.pairs[key];
      save();
      return { message: "Disconnected." };
    },
    "POST /v1/jobs": async ({ key, pair }, body) =>
      jobs.enqueue(await body(64 * 1024 * 1024), pair, () => state.pairs[key] === pair),
  };

  return async function handle(req, route, body) {
    const { origin, authorization } = req.headers;
    if (route === "/v1/pair" && req.method === "POST") return pairBrowser(origin, await body());
    const session = authenticate(origin, authorization);
    const job = /^\/v1\/jobs\/([a-f0-9-]{36})$/.exec(route);
    if (job && req.method === "GET") return jobs.find(job[1], session.pair.id);
    const name = req.method + " " + route;
    if (!Object.hasOwn(routes, name)) throw fail(404, "Unknown endpoint.");
    return routes[name](session, body);
  };
}

module.exports = { createErpApi };
