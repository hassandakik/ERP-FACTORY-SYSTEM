/**
 * Files sent in staff conversations, against PostgreSQL in one rolled-back
 * transaction per test. They used to be written to the server's own disk under
 * an address that nothing served.
 */
import { describe, expect, it } from "vitest";

import { UPLOADED_FILE_DOWNLOAD_PATHS } from "../server/security/uploadedFileResponse";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PDF = Buffer.from("%PDF-1.4 bill of lading");

const userWithRole = async (w: FactoryWorld, role: string) => {
  const [{ id }] = await w.q<{ id: string }>(
    `SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = $2`,
    [w.companyId, role]
  );
  return id;
};

const upload = async (agent: FactoryWorld["agent"], name = "bill.pdf") => {
  const res = await agent.post("/api/chat/upload").attach("file", PDF, name);
  expect(res.status, res.text).toBe(200);
  return res.body as { fileUrl: string; fileName: string; fileType: string; fileSize: number };
};

const storedFiles = async (w: FactoryWorld) =>
  (await w.q(`SELECT id FROM chat_attachments WHERE uploaded_by = $1`, [w.userId])).length;

describe("files in staff conversations", () => {
  it("are sent through the guard that stops an upload running as a page or script", () => {
    expect(UPLOADED_FILE_DOWNLOAD_PATHS).toContain("/api/chat/attachments");
  });

  it("opens for the two people of the message and for nobody else", () =>
    withFactoryWorld(async (w) => {
      const friend = await w.agentFor("Manager");
      const stranger = await w.agentFor("Accountant");
      const friendId = await userWithRole(w, "Manager");
      const file = await upload(w.agent);
      expect(file).toMatchObject({ fileName: "bill.pdf", fileType: "application/pdf", fileSize: PDF.length });

      expect((await friend.get(file.fileUrl)).status).toBe(404);
      const sent = await w.agent.post("/api/chat/messages").send({ receiverId: friendId, ...file });
      expect(sent.status, sent.text).toBe(200);
      expect(sent.body).toMatchObject(file);

      for (const agent of [w.agent, friend]) {
        const opened = await agent.get(file.fileUrl);
        expect(opened.status, opened.text).toBe(200);
        expect(opened.headers["content-type"]).toBe("application/pdf");
        expect(Buffer.compare(opened.body, PDF)).toBe(0);
      }
      expect((await stranger.get(file.fileUrl)).status).toBe(404);
      expect((await w.agent.get("/api/chat/attachments/not-an-id")).status).toBe(404);
    }));

  it("sends only a file the sender uploaded, with the stored name and type", () =>
    withFactoryWorld(async (w) => {
      const friend = await w.agentFor("Manager");
      const friendId = await userWithRole(w, "Manager");
      const mine = await upload(w.agent);
      const send = (agent: FactoryWorld["agent"], receiverId: string, fileUrl: string) =>
        agent.post("/api/chat/messages").send({ receiverId, fileUrl, fileName: "other.exe", fileType: "image/png" });

      // Naming someone else's file must not open it for the person who names it.
      expect((await send(friend, w.userId, mine.fileUrl)).status).toBe(400);
      expect((await friend.get(mine.fileUrl)).status).toBe(404);
      expect((await send(w.agent, friendId, "https://example.com/a.pdf")).status).toBe(400);

      const sent = await send(w.agent, friendId, mine.fileUrl);
      expect(sent.body).toMatchObject({ fileName: "bill.pdf", fileType: "application/pdf", fileSize: PDF.length });
    }));

  it("downloads a file whose stored type could run as a page, instead of showing it", () =>
    withFactoryWorld(async (w) => {
      const file = await upload(w.agent);
      await w.q(`UPDATE chat_attachments SET mime_type = 'text/html' WHERE uploaded_by = $1`, [w.userId]);
      const opened = await w.agent.get(file.fileUrl);
      expect(opened.headers["content-type"]).toBe("application/octet-stream");
      expect(opened.headers["content-disposition"]).toMatch(/^attachment/);
      expect(opened.headers["x-content-type-options"]).toBe("nosniff");
    }));

  it("deletes the file once both people have cleared the conversation", () =>
    withFactoryWorld(async (w) => {
      const friend = await w.agentFor("Manager");
      const friendId = await userWithRole(w, "Manager");
      const file = await upload(w.agent);
      await w.agent.post("/api/chat/messages").send({ receiverId: friendId, ...file });

      expect((await friend.delete(`/api/chat/messages/${w.userId}`)).status).toBe(200);
      expect((await friend.get(file.fileUrl)).status).toBe(404);
      expect((await w.agent.get(file.fileUrl)).status).toBe(200);
      expect(await storedFiles(w)).toBe(1);

      expect((await w.agent.delete(`/api/chat/messages/${friendId}`)).status).toBe(200);
      expect(await storedFiles(w)).toBe(0);
    }));

  it("drops a file that was uploaded a day ago and never sent, and keeps a sent one", () =>
    withFactoryWorld(async (w) => {
      await w.agentFor("Manager");
      const friendId = await userWithRole(w, "Manager");
      const sent = await upload(w.agent, "sent.pdf");
      await w.agent.post("/api/chat/messages").send({ receiverId: friendId, ...sent });
      await upload(w.agent, "forgotten.pdf");
      await w.q(`UPDATE chat_attachments SET uploaded_at = now() - interval '2 days' WHERE uploaded_by = $1`, [
        w.userId,
      ]);

      await upload(w.agent, "new.pdf");
      const names = await w.q<{ file_name: string }>(
        `SELECT file_name FROM chat_attachments WHERE uploaded_by = $1 ORDER BY file_name`,
        [w.userId]
      );
      expect(names.map((row) => row.file_name)).toEqual(["new.pdf", "sent.pdf"]);
    }));
});
