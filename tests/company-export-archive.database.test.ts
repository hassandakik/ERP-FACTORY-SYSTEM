/** The company export: one workbook per company in a temporary ZIP, its run record, download and removal. */
import { existsSync, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import JSZip from "jszip";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { readExcel } from "../server/excelHelper";
import { buildFullExportZip } from "../server/helpers/buildFullExportZip";
import { createExportRun, finishExportRun, updateExportRun } from "../server/helpers/exportRunTracker";
import { createScheduledExportArtifact } from "../server/helpers/scheduledExportArtifact";
import {
  cleanupStaleTemporaryExportArchives,
  streamTemporaryExportArchive,
} from "../server/helpers/temporaryExportArchive";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("company export archive", () => {
  it("writes one workbook per company, serves it once and removes it", async () => {
    await withFactoryWorld(
      async ({ companyId }) => {
        const steps: string[] = [];
        const companies = [
          { id: companyId, name: "North / South" },
          { id: 2147483000, name: "Closed" },
        ];
        const artifact = await createScheduledExportArtifact(
          "daily run",
          companies,
          "2026-01-01",
          "2026-12-31",
          (step) => {
            steps.push(step);
          }
        );
        expect(artifact.names).toContain("North / South");
        expect(steps[0]).toBe("[North / South] Building workbook one sheet at a time...");
        expect(path.basename(artifact.filePath)).toMatch(/^erp-export-scheduled-daily_run-/);
        expect(artifact.attachment).toEqual({ filePath: artifact.filePath, sizeBytes: artifact.sizeBytes });

        const app = express();
        app.get("/file", (_req, res, next) => {
          streamTemporaryExportArchive(res, artifact.filePath, 'all"companies.zip').catch(next);
        });
        const sent = await request(app)
          .get("/file")
          .buffer(true)
          .parse((res, done) => {
            const parts: Buffer[] = [];
            res.on("data", (part: Buffer) => parts.push(part));
            res.on("end", () => done(null, Buffer.concat(parts)));
          });
        expect(sent.status).toBe(200);
        expect(sent.headers["content-disposition"]).toBe(
          "attachment; filename=\"allcompanies.zip\"; filename*=UTF-8''all%22companies.zip"
        );
        expect(sent.headers["content-length"]).toBe(String(artifact.sizeBytes));
        const zip = await JSZip.loadAsync(sent.body);
        const name = Object.keys(zip.files).find((file) => file.startsWith("North  South_Export_"));
        const entry = await zip.file(String(name))?.async("nodebuffer");
        expect((await readExcel(Buffer.from(entry ?? []))).SheetNames.length).toBeGreaterThan(1);

        await artifact.dispose();
        await artifact.dispose();
        expect(existsSync(artifact.filePath)).toBe(false);
        const gone = await request(app).get("/file");
        expect(gone.status).toBe(500);
        expect(gone.text).toContain("Export archive has expired or was already downloaded");

        const buffered = await buildFullExportZip([companies[0]]);
        expect(buffered.names).toEqual(["North / South"]);
        expect(Object.keys((await JSZip.loadAsync(buffered.zip)).files)).toEqual([name]);
      },
      { companyType: "erp" }
    );
  });

  it("refuses to produce an empty archive and leaves no file behind", async () => {
    await withFactoryWorld(async () => {
      await expect(createScheduledExportArtifact("none", [])).rejects.toThrow("Export aborted");
      const left = await fs.readdir(os.tmpdir());
      expect(left.filter((file) => file.startsWith("erp-export-scheduled-none"))).toEqual([]);
      await expect(buildFullExportZip([])).rejects.toThrow("ZIP would be empty");
    });
  });

  it("clears only its own forgotten archives", async () => {
    const old = path.join(os.tmpdir(), `erp-export-forgotten-${process.pid}.zip`);
    const other = path.join(os.tmpdir(), `another-${process.pid}.zip`);
    await fs.writeFile(old, "x");
    await fs.writeFile(other, "x");
    try {
      const { mtimeMs } = await fs.stat(old);
      await cleanupStaleTemporaryExportArchives(mtimeMs + 1000, 60_000);
      expect(existsSync(old)).toBe(true);
      expect(await cleanupStaleTemporaryExportArchives(mtimeMs + 60_000, 60_000)).toBeGreaterThanOrEqual(1);
      expect([existsSync(old), existsSync(other)]).toEqual([false, true]);
    } finally {
      await fs.rm(old, { force: true });
      await fs.rm(other, { force: true });
    }
  });

  it("records what happened to a run", async () => {
    await withFactoryWorld(async ({ q }) => {
      const id = await createExportRun("scheduled");
      await updateExportRun(id, {
        companiesCount: 2,
        companyFilesCount: 1,
        zipSizeBytes: 900,
        skippedCompanies: "Closed",
      });
      await updateExportRun(id, { emailAttempted: true });
      await finishExportRun(id, { status: "partial", emailSuccess: false, emailError: "mailbox full", unknown: 1 });
      const [run] = await q("SELECT * FROM daily_export_runs WHERE id=$1", [id]);
      expect(run).toMatchObject({
        run_type: "scheduled",
        status: "partial",
        companies_count: 2,
        company_files_count: 1,
        skipped_companies: "Closed",
        email_attempted: true,
        email_success: false,
        email_error: "mailbox full",
        whatsapp_attempted: false,
      });
      expect(run.finished_at).not.toBeNull();
    });
  });
});
