/** The conversation and evidence of a support ticket, and the sample data of a development server. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

afterEach(() => vi.unstubAllEnvs());

const PDF = Buffer.from("%PDF-1.4 evidence of the problem");

describe("a support ticket", () => {
  it("collects comments and files of the people on it and hides them from others", () =>
    withFactoryWorld(async (w) => {
      const worker = await w.agentFor("Manager");
      const stranger = await w.agentFor("Normal User");
      const [{ id: workerId }] = await w.q<{ id: string }>(
        "SELECT user_id AS id FROM user_company_roles WHERE company_id=$1 AND role='Manager'",
        [w.companyId]
      );
      const made = await w.agent.post("/api/tickets").send({
        title: "Printer stopped",
        description: "No labels since noon",
        category: "Hardware",
        sourceMode: "factory",
        assignedTo: workerId,
      });
      expect(made.status, made.text).toBe(201);
      const url = `/api/tickets/${made.body.ticket.id}`;

      const said = await worker.post(`${url}/comments`).send({ body: "  Restarted it  " });
      expect([said.status, said.body.comment.body]).toEqual([201, "Restarted it"]);
      expect((await worker.post(`${url}/comments`).send({ body: "   " })).body.message).toBe("TICKET_INVALID_COMMENT");
      expect((await stranger.post(`${url}/comments`).send({ body: "me too" })).status).toBeGreaterThanOrEqual(403);
      expect((await w.agent.post("/api/tickets/999999999/comments").send({ body: "x" })).status).toBe(404);

      const wrong = await worker.post(`${url}/attachments`).attach("file", Buffer.from("just some text"), "a.pdf");
      expect([wrong.status, wrong.body.message]).toEqual([400, "TICKET_INVALID_ATTACHMENT"]);
      const sent = await worker.post(`${url}/attachments`).attach("file", PDF, "log.pdf");
      expect(sent.status, sent.text).toBe(201);
      expect(sent.body.attachment).toMatchObject({
        fileName: "log.pdf",
        mimeType: "application/pdf",
        sizeBytes: PDF.length,
        uploadedBy: workerId,
      });
      const file = await w.agent.get(`${url}/attachments/${sent.body.attachment.id}`);
      expect([file.status, file.headers["content-type"], file.headers["x-content-type-options"]]).toEqual([
        200,
        "application/pdf",
        "nosniff",
      ]);
      expect(Buffer.compare(file.body, PDF)).toBe(0);

      const talk = await w.agent.get(`${url}/conversation`);
      expect(talk.body.comments).toMatchObject([{ body: "Restarted it", authorId: workerId }]);
      expect(talk.body.attachments).toMatchObject([{ fileName: "log.pdf" }]);
      const events = talk.body.events.map((event: { eventType: string }) => event.eventType);
      expect(events).toEqual(expect.arrayContaining(["comment_added", "attachment_added"]));
      const queued = await w.q("SELECT event_type FROM support_ticket_outbox WHERE ticket_id=$1", [
        made.body.ticket.id,
      ]);
      expect(queued.map((row) => row.event_type)).toEqual(
        expect.arrayContaining(["ticket_comment", "ticket_attachment"])
      );
    }));
});

describe("sample data", () => {
  it("is refused outside development and otherwise adds labelled bales to the sample company", () =>
    withFactoryWorld(async (w) => {
      const seed = () => w.agent.post("/api/dev/seed").send({});
      const refused = await seed();
      expect([refused.status, refused.body.message]).toEqual([403, "Dev seed only available in development"]);
      await w.q("INSERT INTO companies(id,code,name,company_type) VALUES(11,$1,'Sample','factory')", [`${w.tag}S`]);
      await w.q("INSERT INTO locations(id,company_id,code,name) VALUES(184,11,$1,'Sample yard')", [`${w.tag}SL`]);
      vi.stubEnv("NODE_ENV", "development");
      const first = await seed();
      expect(first.status, first.text).toBe(200);
      expect(first.body).toMatchObject({ bales: 25, message: "Seed data created successfully" });
      const second = await seed();
      expect([second.body.bales, second.body.products]).toEqual([25, first.body.products]);
      expect(
        await w.q(
          `SELECT (SELECT count(*)::int FROM production_bales WHERE company_id=11) AS bales,
                  (SELECT count(*)::int FROM bale_products WHERE company_id=11) AS products,
                  (SELECT next_number::int FROM bale_sequences WHERE company_id=11) AS next,
                  (SELECT count(*)::int FROM bale_label_prints WHERE company_id=11) AS labels`
        )
      ).toEqual([
        {
          bales: 50,
          products: first.body.products,
          next: 51,
          labels: first.body.labelPrints + second.body.labelPrints,
        },
      ]);
    }));
});
