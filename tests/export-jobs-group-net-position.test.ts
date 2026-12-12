/**
 * The Group Net Position workbook can run as a background export job:
 * ?async=1 answers 202 at once, the job is polled at /api/export-jobs/:id and
 * the XLSX is fetched from /api/export-jobs/:id/download. Only the user who
 * started a job can see it. Real database, one rolled-back world.
 */
import ExcelJS from "exceljs";
import { afterAll, describe, expect, it } from "vitest";

import { stopWorkbookWorker } from "../server/lib/exportWorker/workbookWorker";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

afterAll(async () => {
  await stopWorkbookWorker();
});

describe("background export jobs", () => {
  it("starts the group net position export as a job and serves the workbook to its owner only", () =>
    withFactoryWorld(async (w) => {
      const started = await w.agent
        .get("/api/stats/group-net-position-excel")
        .query({ async: "1", toDate: "2026-03-31" })
        .expect(202);
      expect(started.body).toMatchObject({
        status: "running",
        fileName: "group-net-position-2026-03-31.xlsx",
        statusUrl: `/api/export-jobs/${started.body.id}`,
      });

      let status = started.body.status as string;
      for (let attempt = 0; attempt < 100 && status === "running"; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        status = (await w.agent.get(started.body.statusUrl).expect(200)).body.status;
      }
      expect(status).toBe("done");

      const download = await w.agent
        .get(started.body.downloadUrl)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(download.headers["content-disposition"]).toContain("group-net-position-2026-03-31.xlsx");
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(download.body as ArrayBuffer);
      expect(workbook.worksheets.length).toBeGreaterThan(0);

      const stranger = await w.agentFor("Admin");
      await stranger.get(started.body.statusUrl).expect(404);
      await stranger.get(started.body.downloadUrl).expect(404);
    }));
});
