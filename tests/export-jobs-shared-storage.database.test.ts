/**
 * Background exports are kept in export_jobs (server/services/exportJobs.ts):
 * any server answers the poll and the download, a job whose server stopped is
 * reported as failed, and old jobs are removed by the next export.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { pool } from "../server/db";
import {
  createExportJob,
  ExportJobLimitError,
  getExportJob,
  sendExportJobFile,
  startWorkbookJob,
} from "../server/services/exportJobs";

const owner = `export-jobs-test-${process.pid}`;
const workbook = {
  startedBy: owner,
  kind: "workbook",
  mode: "download",
  fileName: 'all"companies.xlsx',
  contentType: "application/octet-stream",
} as const;
const clear = () => pool.query("DELETE FROM export_jobs WHERE started_by = $1", [owner]);

beforeEach(clear);
afterAll(clear);

describe("export jobs in the database", () => {
  it("keeps progress in order and serves the stored file with a safe name", async () => {
    const job = await createExportJob(workbook);
    for (let index = 0; index < 205; index += 1) job.addStep(`step ${index}`);
    expect(await getExportJob(job.id, "all-companies")).toBeNull();
    await job.finish(Buffer.from("file"));
    job.addStep("too late");
    const saved = await getExportJob(job.id, "workbook");
    expect(saved).toMatchObject({ status: "done", hasFile: true, sizeBytes: 4, startedBy: owner });
    expect(saved?.steps).toHaveLength(200);
    expect(saved?.steps.at(-1)?.message).toBe("step 204");
    expect(saved).not.toHaveProperty("content");

    const app = express();
    app.get("/file", (_req, res, next) => {
      sendExportJobFile(res, job.id, workbook.fileName).catch(next);
    });
    const sent = await request(app).get("/file");
    expect(String(sent.body)).toBe("file");
    expect(sent.headers["content-disposition"]).toBe(
      "attachment; filename=\"allcompanies.xlsx\"; filename*=UTF-8''all%22companies.xlsx"
    );
  });

  it("reports a job as failed when the server running it stopped", async () => {
    const job = await createExportJob(workbook);
    expect((await getExportJob(job.id, "workbook"))?.status).toBe("running");
    await pool.query("UPDATE export_jobs SET heartbeat_at = now() - interval '3 minutes' WHERE id = $1", [job.id]);
    expect(await getExportJob(job.id, "workbook")).toMatchObject({
      status: "failed",
      error: expect.stringContaining("server restarted"),
    });
    // It no longer counts against the limit.
    await createExportJob(workbook);
    await createExportJob(workbook);
    await expect(createExportJob(workbook)).rejects.toBeInstanceOf(ExportJobLimitError);
  });

  it("allows two running workbooks per person when several start at once", async () => {
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => createExportJob(workbook)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
  });

  it("records why a workbook failed", async () => {
    const started = await startWorkbookJob({
      startedBy: owner,
      fileName: workbook.fileName,
      contentType: workbook.contentType,
      produce: () => Promise.reject(new Error("no rate")),
    });
    await expect.poll(async () => (await getExportJob(started.id, "workbook"))?.status).toBe("failed");
    expect((await getExportJob(started.id, "workbook"))?.error).toBe("no rate");
  });

  it("removes jobs that ended more than 30 minutes ago", async () => {
    const old = await createExportJob(workbook);
    await old.finish(Buffer.from("old"));
    const recent = await createExportJob(workbook);
    await recent.finish(Buffer.from("recent"));
    await pool.query("UPDATE export_jobs SET finished_at = now() - interval '31 minutes' WHERE id = $1", [old.id]);
    await createExportJob(workbook);
    expect(await getExportJob(old.id, "workbook")).toBeNull();
    expect(await getExportJob(recent.id, "workbook")).not.toBeNull();
    expect(await getExportJob("exp-old-style-id", "workbook")).toBeNull();
  });
});
