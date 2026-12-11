import { expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { retailSackPosFixture } from "./helpers/retailSackPosFixture";

it(
  "limits ordinary stock writes, counts, history, and reports to the operator's assigned store",
  () =>
    withFactoryWorld(async (w) => {
      // The database timezone may differ from the UTC-naive count and report timestamps.
      await w.q("SET LOCAL TIME ZONE 'Africa/Kinshasa'");
      const f = await retailSackPosFixture(w);
      const sack = await f.make("assigned", "12", 4);
      await f.offload([sack]);
      const { variantId } = sack.batches[0];
      const [movementClock] = await w.q(
        "SELECT bool_and(abs(extract(epoch FROM (created_at - (clock_timestamp() AT TIME ZONE 'UTC')))) < 60) AS utc FROM retail_stock_movements WHERE company_id=$1 AND variant_id=$2",
        [w.companyId, variantId]
      );
      expect(movementClock.utc).toBe(true);
      const base = "/api/pos/retail";
      const source = f.mainId;
      const destination = w.locationId;
      const assign = async (location: number | null) => {
        await w.q("UPDATE user_company_roles SET assigned_location_id=$3 WHERE user_id=$1 AND company_id=$2", [
          w.userId,
          w.companyId,
          location,
        ]);
      };
      const transfer = {
        idempotencyKey: w.tag + "-move",
        variantId,
        fromLocationId: source,
        toLocationId: destination,
        quantity: 1,
      };
      const count = await w.agent.post(base + "/stock-counts").send({ locationId: destination, startNow: false });
      expect(count.status, count.text).toBe(201);
      const countPath = base + "/stock-counts/" + count.body.id;

      // An explicit role assignment narrows even an administrator who also has both user_locations.
      await assign(source);
      const scoped = await w.agent.get("/api/retail/stock/lookup").query({ variantId });
      expect(scoped.status, scoped.text).toBe(200);
      expect(scoped.body.totalQuantity).toBe(4);
      expect(scoped.body.stocks.every((s: { locationId: number }) => s.locationId === source)).toBe(true);
      expect(
        (
          await w.agent.post(base + "/adjustments").send({
            idempotencyKey: w.tag + "-adj",
            variantId,
            locationId: destination,
            quantityDelta: 2,
            reason: "Count",
          })
        ).status
      ).toBe(403);
      expect((await w.agent.post(base + "/transfers").send(transfer)).status).toBe(403);
      const sent = await w.agent.post(base + "/transfers/dispatch").send(transfer);
      expect(sent.status, sent.text).toBe(201);
      const receive = base + "/transfers/" + sent.body.operationId + "/receive";
      expect((await w.agent.post(receive).send({ idempotencyKey: w.tag + "-receive" })).status).toBe(403);
      expect((await w.agent.post(base + "/stock-counts").send({ locationId: destination })).status).toBe(403);
      expect((await w.agent.get(countPath)).status).toBe(404);
      expect((await w.agent.get(countPath + "/variance")).status).toBe(404);
      for (const [action, body] of [
        ["start", {}],
        ["scan", { variantId, quantity: 1 }],
        ["review", {}],
        ["recount", {}],
        ["finalize", {}],
        ["cancel", { reason: "Recount" }],
      ] as const) {
        expect((await w.agent.post(countPath + "/" + action).send(body)).status, action).toBe(404);
      }
      expect((await w.agent.patch(countPath + "/lines/1").send({ countedQuantity: 1 })).status).toBe(404);
      const countReport = await w.agent.get(base + "/stock-counts/report");
      expect(countReport.status, countReport.text).toBe(200);
      expect(countReport.body.sessions).toEqual([]);
      expect((await w.agent.get(base + "/stock-counts").query({ locationId: destination })).status).toBe(403);
      // The paged rows, count, summary and facets must share the same assigned-location gate.
      const countPagePath = base + "/stock-counts/page";
      const hiddenPage = await w.agent.get(countPagePath);
      expect(hiddenPage.status, hiddenPage.text).toBe(200);
      expect(hiddenPage.body.items).toEqual([]);
      expect(hiddenPage.body.total).toBe(0);
      expect(hiddenPage.body.summary.sessionCount).toBe(0);
      const hiddenFacet = await w.agent.get(countPagePath).query({ headerField: "location", headerSearch: "", headerOffset: 0 });
      expect(hiddenFacet.status, hiddenFacet.text).toBe(200);
      expect(hiddenFacet.body.values).toEqual([]);
      expect((await w.agent.get(countPagePath).query({ locationId: destination })).status).toBe(403);
      expect((await w.agent.get(countPagePath).query({ locationId: destination, headerField: "location", headerSearch: "" })).status).toBe(403);

      const movements = await w.agent.get(base + "/movements");
      expect(movements.status, movements.text).toBe(200);
      expect(movements.body.length).toBeGreaterThan(0);
      expect(movements.body.every((row: { locationId: number }) => row.locationId === source)).toBe(true);
      expect(movements.body.some((row: { metadata: object }) => "sackStock" in row.metadata)).toBe(false);
      const variantHistory = await w.agent.get(`/api/retail/variants/${variantId}/movements`);
      expect(variantHistory.status, variantHistory.text).toBe(200);
      expect(variantHistory.body.every((row: { locationId: number }) => row.locationId === source)).toBe(true);
      for (const path of ["stock", "variant-sales", "dashboard"]) {
        expect(
          (await w.agent.get("/api/retail/reporting/" + path).query({ locationId: destination })).status,
          path
        ).toBe(403);
      }
      const report = await w.agent.get("/api/retail/reporting/stock");
      expect(report.status, report.text).toBe(200);
      expect(report.body.find((r: { variantId: number }) => r.variantId === variantId)).toMatchObject({ quantity: 3 });
      expect((await w.agent.get("/api/retail/reporting/audit")).status).toBe(403);

      await assign(destination);
      expect((await w.agent.get(countPath)).status).toBe(200);
      const allowedPage = await w.agent.get(countPagePath);
      expect(allowedPage.status, allowedPage.text).toBe(200);
      expect(allowedPage.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: count.body.id, locationId: destination })]));
      expect(allowedPage.body.items.every((row: { locationId: number }) => row.locationId === destination)).toBe(true);
      expect((await w.agent.post(receive).send({ idempotencyKey: w.tag + "-receive" })).status).toBe(201);
      const received = await w.agent.get("/api/retail/stock/lookup").query({ variantId });
      expect(received.body.totalQuantity).toBe(1);
      await assign(null);
      const all = await w.agent.get("/api/retail/stock/lookup").query({ variantId });
      expect(all.body.totalQuantity).toBe(4);
    }),
  120000
);
