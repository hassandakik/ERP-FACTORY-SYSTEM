/**
 * Company exchange-rate routes (server/routes/auth/exchangeRateRoutes.ts) over HTTP
 * in one rolled-back company per test: another company's id on every read,
 * unconfigured and configured pairs, pair-filter refusals, asOf validation and
 * future dates, check-today with today's, an older and an invalid stored rate,
 * and every save refusal (read-only role, validation, unconfigured pair,
 * changed business date, non-editor back-dating, wrong pair) before the
 * audited save. Refusals write no rate rows.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { _getCached, _invalidateCachedWhere, _setCached } from "../server/services/shared/ttlCache";

const BASE = "/api/exchange-rates";

const configure = (w: FactoryWorld, display: string | null) =>
  w.q(`UPDATE companies SET base_currency = 'USD', display_currency = $2 WHERE id = $1`, [w.companyId, display]);

const addRate = (w: FactoryWorld, date: string, rate: string, from = "USD", to = "ZMW") =>
  w.q(
    `INSERT INTO exchange_rates (company_id, from_currency, to_currency, rate, effective_date) VALUES ($1, $2, $3, $4, $5)`,
    [w.companyId, from, to, rate, date]
  );

const rateRows = async (w: FactoryWorld) =>
  Number(
    (await w.q<{ n: number }>(`SELECT count(*)::int AS n FROM exchange_rates WHERE company_id = $1`, [w.companyId]))[0]
      .n
  );

async function today(w: FactoryWorld): Promise<string> {
  return (await w.agent.get(`${BASE}/check-today`)).body.today as string;
}

describe("exchange-rate reads", () => {
  it("refuses another company's id on every read", () =>
    withFactoryWorld(async (w) => {
      // The company-scope guard refuses any companyId other than the active
      // one (even a company the user belongs to); a repeated active id
      // the guard rejects as malformed, so the route's own mismatch check is a
      // second line of defence that HTTP requests do not reach.
      const repeated = { companyId: [String(w.companyId), String(w.companyId)] };
      expect((await w.agent.get(BASE).query(repeated)).status).toBe(400);
      const member = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'sales', 'USD') RETURNING id`,
        [`${w.tag}M`]
      );
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
        w.userId,
        member,
      ]);
      for (const path of [BASE, `${BASE}/latest`, `${BASE}/check-today`]) {
        const res = await w.agent.get(path).query({ companyId: String(member) });
        expect(res.status, path).toBe(403);
        const foreign = await w.agent.get(path).query({ companyId: String(w.companyId + 100000) });
        expect(foreign.status, path).toBe(403);
        const same = await w.agent.get(path).query({ companyId: String(w.companyId) });
        expect(same.status, path).not.toBe(403);
      }
      expect(
        (
          await w.agent
            .post(BASE)
            .query({ companyId: String(member) })
            .send({})
        ).status
      ).toBe(403);
    }));

  it("treats a company without a display pair as always having a rate and refuses pair filters", () =>
    withFactoryWorld(async (w) => {
      for (const display of [null, "none", "USD"]) {
        await configure(w, display);
        const check = await w.agent.get(`${BASE}/check-today`);
        expect(check.body, String(display)).toMatchObject({ hasRate: true, latestRate: null });
      }
      await addRate(w, "2026-01-01", "20", "USD", "EUR");
      expect((await w.agent.get(BASE)).body).toHaveLength(1);
      const filtered = await w.agent.get(BASE).query({ fromCurrency: "USD", toCurrency: "EUR" });
      expect(filtered.status).toBe(400);
      expect(filtered.body.code).toBe("EXCHANGE_RATE_PAIR_MISMATCH");
      expect((await w.agent.get(`${BASE}/latest`)).status).toBe(400);
    }));

  it("filters history and resolves latest and dated rates for the configured pair", () =>
    withFactoryWorld(async (w) => {
      await configure(w, "ZMW");
      await addRate(w, "2026-01-01", "20");
      await addRate(w, "2026-01-05", "21.5");
      await addRate(w, "2026-01-01", "0.05", "ZMW", "USD");

      expect((await w.agent.get(BASE)).body).toHaveLength(3);
      const pair = await w.agent.get(BASE).query({ fromCurrency: "usd", toCurrency: "ZMW" });
      expect(pair.body.map((r: { rate: string }) => Number(r.rate)).sort()).toEqual([20, 21.5]);
      expect((await w.agent.get(BASE).query({ fromCurrency: "USD" })).body.message).toMatch(/Both fromCurrency/);
      expect((await w.agent.get(BASE).query({ toCurrency: "ZMW" })).status).toBe(400);
      const wrong = await w.agent.get(BASE).query({ fromCurrency: "ZMW", toCurrency: "USD" });
      expect(wrong.body.code).toBe("EXCHANGE_RATE_PAIR_MISMATCH");
      expect((await w.agent.get(BASE).query({ fromCurrency: "USD", toCurrency: "EUR" })).status).toBe(400);

      const latestQuery = { fromCurrency: "USD", toCurrency: "ZMW" };
      expect((await w.agent.get(`${BASE}/latest`).query({ fromCurrency: "USD" })).status).toBe(400);
      const latest = await w.agent.get(`${BASE}/latest`).query(latestQuery);
      expect(Number(latest.body.rate)).toBe(21.5);
      const dated = await w.agent.get(`${BASE}/latest`).query({ ...latestQuery, asOf: "2026-01-03" });
      expect(Number(dated.body.rate)).toBe(20);
      const before = await w.agent.get(`${BASE}/latest`).query({ ...latestQuery, asOf: "2025-12-31" });
      expect(before.body).toBeNull();
      const invalid = await w.agent.get(`${BASE}/latest`).query({ ...latestQuery, asOf: "2026-02-30" });
      expect(invalid.body.code).toBe("EXCHANGE_RATE_DATE_INVALID");
      const twice = await w.agent.get(`${BASE}/latest?fromCurrency=USD&toCurrency=ZMW&asOf=2026-01-01&asOf=2026-01-02`);
      expect(twice.body.code).toBe("EXCHANGE_RATE_DATE_INVALID");
      const future = await w.agent.get(`${BASE}/latest`).query({ ...latestQuery, asOf: "2999-01-01" });
      expect(future.body.code).toBe("EXCHANGE_RATE_FUTURE_DATE");
    }));

  it("reports today's rate, an older rate and an unusable stored rate in check-today", () =>
    withFactoryWorld(async (w) => {
      await configure(w, "ZMW");
      const missing = await w.agent.get(`${BASE}/check-today`);
      expect(missing.body).toMatchObject({ hasRate: false, missingRate: true });
      await addRate(w, "2026-01-01", "0");
      expect((await w.agent.get(`${BASE}/check-today`)).body).toMatchObject({ hasRate: false, missingRate: true });
      await addRate(w, "2026-01-02", "19");
      const older = await w.agent.get(`${BASE}/check-today`);
      expect(older.body).toMatchObject({ hasRate: false, missingRate: false });
      expect(Number(older.body.latestRate.rate)).toBe(19);
      await addRate(w, older.body.today, "22");
      const current = await w.agent.get(`${BASE}/check-today`);
      expect(current.body).toMatchObject({ hasRate: true, missingRate: false, today: older.body.today });
    }));
});

describe("exchange-rate saves", () => {
  it("refuses read-only roles, invalid bodies, unconfigured and wrong pairs and stale daily dates", () =>
    withFactoryWorld(async (w) => {
      const date = await today(w);
      const body = { fromCurrency: "USD", toCurrency: "ZMW", rate: "21", effectiveDate: date };
      const viewer = await w.agentFor("View Only");
      expect((await viewer.post(BASE).send(body)).status).toBe(403);
      expect((await w.agent.post(BASE).query({ companyId: "999999" }).send(body)).status).toBe(403);
      const empty = await w.agent.post(BASE).send({});
      expect([empty.status, empty.body.code]).toEqual([400, "REQUEST_VALIDATION_FAILED"]);
      const invalid = await w.agent.post(BASE).send({ ...body, rate: "-1" });
      expect(invalid.status).toBe(400);
      expect(invalid.body.message).toBe("Validation error");

      await configure(w, null);
      for (const patch of [{ fromCurrency: "EUR" }, { toCurrency: "USD" }]) {
        const res = await w.agent.post(BASE).send({ ...body, ...patch });
        expect(res.status, JSON.stringify(patch)).toBe(409);
        expect(res.body.code).toBe("EXCHANGE_RATE_NOT_CONFIGURED");
      }

      await configure(w, "ZMW");
      const stale = await w.agent.post(BASE).send({ ...body, daily: true, effectiveDate: "2026-01-01" });
      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ code: "EXCHANGE_RATE_BUSINESS_DATE_CHANGED", today: date });
      const wrongPair = await w.agent.post(BASE).send({ ...body, toCurrency: "EUR" });
      expect(wrongPair.status).toBe(400);
      expect(wrongPair.body.code).toBe("EXCHANGE_RATE_PAIR_MISMATCH");

      const manager = await w.agentFor("Manager");
      expect((await manager.post(BASE).send({ ...body, effectiveDate: "2026-01-01" })).status).toBe(403);
      expect(await rateRows(w)).toBe(0);
    }));

  it("saves today's rate for a non-editor and any date for an editor without a configured pair", () =>
    withFactoryWorld(async (w) => {
      await configure(w, "ZMW");
      const date = await today(w);
      const manager = await w.agentFor("Manager");
      const saved = await manager
        .post(BASE)
        .send({ fromCurrency: "USD", toCurrency: "ZMW", rate: "21.25", effectiveDate: date, daily: true });
      expect(saved.status).toBe(200);
      expect(saved.headers["cache-control"]).toBe("private, no-store");
      expect(Number(saved.body.rate)).toBe(21.25);

      await configure(w, null);
      const editor = await w.agent
        .post(BASE)
        .send({ fromCurrency: "USD", toCurrency: "EUR", rate: "0.9", effectiveDate: "2026-01-01" });
      expect(editor.status).toBe(200);
      expect(editor.body).toMatchObject({ fromCurrency: "USD", toCurrency: "EUR" });
      expect(await rateRows(w)).toBe(2);
    }));
});

describe("audited, cache-clearing rate saves", () => {
  const auditRows = (w: FactoryWorld) =>
    w.q<{ action: string; changes: Record<string, { old: unknown; new: unknown }> }>(
      `SELECT action, changes FROM audit_log WHERE table_name = 'exchange_rates' AND company_id = $1 ORDER BY id`,
      [w.companyId]
    );

  it("audits a new and a revised rate, but not a resubmission of the same rate, and posts no voucher", () =>
    withFactoryWorld(async (w) => {
      await configure(w, "ZMW");
      const body = { fromCurrency: "USD", toCurrency: "ZMW", rate: "21.25", effectiveDate: "2026-01-05" };
      const [{ vouchers }] = await w.q<{ vouchers: number }>(
        `SELECT count(*)::int AS vouchers FROM vouchers WHERE company_id = $1`,
        [w.companyId]
      );
      expect((await w.agent.post(BASE).send(body)).status).toBe(200);
      expect((await w.agent.post(BASE).send({ ...body, rate: "21.2500" })).status).toBe(200);
      expect((await w.agent.post(BASE).send({ ...body, rate: "22" })).status).toBe(200);

      const audits = await auditRows(w);
      expect(audits.map((row) => row.action)).toEqual(["create", "update"]);
      expect([Number(audits[1].changes.rate.old), Number(audits[1].changes.rate.new)]).toEqual([21.25, 22]);
      expect(audits[1].changes).toMatchObject({
        effectiveDate: { old: "2026-01-05", new: "2026-01-05" },
        valuationScope: { new: "CURRENT_MANAGEMENT_USD_ONLY" },
      });
      expect(await rateRows(w)).toBe(1);
      const [{ after }] = await w.q<{ after: number }>(
        `SELECT count(*)::int AS after FROM vouchers WHERE company_id = $1`,
        [w.companyId]
      );
      expect(after).toBe(vouchers);
    }));

  it("refuses to save over legacy duplicate rows for the same day and pair", () =>
    withFactoryWorld(async (w) => {
      await configure(w, "ZMW");
      await w.q(`DROP INDEX exchange_rates_company_date_pair_unique`);
      await addRate(w, "2026-01-05", "21");
      await addRate(w, "2026-01-05", "22");
      const res = await w.agent
        .post(BASE)
        .send({ fromCurrency: "USD", toCurrency: "ZMW", rate: "23", effectiveDate: "2026-01-05" });
      expect([res.status, res.body.code]).toEqual([409, "FX_RATE_DUPLICATE_ROWS"]);
      expect(await auditRows(w)).toEqual([]);
    }));

  it("clears this company's cached financial reads after the save, and nothing of other companies", () =>
    withFactoryWorld(async (w) => {
      await configure(w, "ZMW");
      const other = w.companyId + 100000;
      _setCached(`net-profit:${w.companyId}:live`, { stale: true }, 60_000);
      _setCached(`group-net-position:2026-01-05:live:${other},${w.companyId}`, { stale: true }, 60_000);
      _setCached(`net-profit:${other}:live`, { kept: true }, 60_000);
      const res = await w.agent
        .post(BASE)
        .send({ fromCurrency: "USD", toCurrency: "ZMW", rate: "21.25", effectiveDate: "2026-01-05" });
      expect(res.status).toBe(200);
      expect(_getCached(`net-profit:${w.companyId}:live`)).toBeNull();
      expect(_getCached(`group-net-position:2026-01-05:live:${other},${w.companyId}`)).toBeNull();
      expect(_getCached(`net-profit:${other}:live`)).toEqual({ kept: true });
    }));
});

describe("Net Position read caching", () => {
  it("never caches a live read in this process, which a rate change would make stale; caches a dated one", () =>
    withFactoryWorld(async (w) => {
      const ours = (key: string) => key.startsWith(`net-profit:${w.companyId}:`);
      _invalidateCachedWhere(ours);
      const live = await w.agent.get("/api/stats/net-profit");
      expect(live.status, live.text).toBe(200);
      expect(live.headers["cache-control"]).toBe("private, no-store");
      expect(_invalidateCachedWhere(ours)).toBe(0);
      const dated = await w.agent.get("/api/stats/net-profit").query({ toDate: "2026-01-31" });
      expect(dated.status, dated.text).toBe(200);
      expect(_invalidateCachedWhere(ours)).toBe(1);
    }));
});

describe("historical rate preview (rates as of a date)", () => {
  const PREVIEW = "/api/accounts/multi-currency/rates-as-of";

  it("uses the rate effective on the date, never a later one, without revaluing history", () =>
    withFactoryWorld(async (w) => {
      await configure(w, "ZMW");
      const date = await today(w);
      await addRate(w, "2026-01-01", "20");
      await addRate(w, "2026-02-01", "25");
      const res = await w.agent.get(PREVIEW).query({ asOf: "2026-01-15" });
      expect(res.status, res.text).toBe(200);
      expect(res.headers["cache-control"]).toBe("private, no-store");
      expect(res.body).toMatchObject({
        companyId: w.companyId,
        requestedAsOf: "2026-01-15",
        valuationMode: "EFFECTIVE_RATE_PREVIEW_ONLY",
        historicalBookUsdLocked: true,
        historicalBalancesRevalued: false,
        unresolvedCurrencies: [],
      });
      expect(res.body.rates).toHaveLength(1);
      expect(res.body.rates[0]).toMatchObject({ currency: "ZMW", status: "RESOLVED" });
      // The January rate, not the later February one.
      expect(res.body.rates[0].rate).toMatchObject({ effectiveDate: "2026-01-01" });
      expect(Number(res.body.rates[0].rate.rateUnitPerBase)).toBe(20);

      const before = await w.agent.get(PREVIEW).query({ asOf: "2025-12-31" });
      expect(before.body).toMatchObject({ unresolvedCurrencies: ["ZMW"] });
      expect(before.body.rates[0]).toMatchObject({ currency: "ZMW", status: "MISSING" });
      expect(await rateRows(w)).toBe(2);

      const tomorrow = new Date(`${date}T00:00:00Z`);
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const future = await w.agent.get(PREVIEW).query({ asOf: tomorrow.toISOString().slice(0, 10) });
      expect([future.status, future.body.code]).toEqual([400, "FX_DATE_FUTURE"]);
      expect((await w.agent.get(PREVIEW)).body.code).toBe("FX_DATE_INVALID");
    }));

  it("refuses a company whose base currency is not USD", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET base_currency = 'EUR' WHERE id = $1`, [w.companyId]);
      const res = await w.agent.get(PREVIEW).query({ asOf: "2026-01-15" });
      expect([res.status, res.body.code]).toEqual([409, "FX_BASE_UNSUPPORTED"]);
    }));
});
