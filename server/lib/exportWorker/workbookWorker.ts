/**
 * XLSX serialisation off the request thread.
 *
 * Building an ExcelJS workbook is cheap next to `workbook.xlsx.writeBuffer()`,
 * which renders every sheet to XML and deflates the zip on the event loop: a
 * 20k-row export holds it for most of a second while no other request is
 * served. Here the workbook's plain model is posted to a worker thread that
 * rebuilds the workbook and writes the bytes there.
 *
 * The worker is one long-lived thread, started on first use and unref'd so it
 * never keeps the process alive. Requests queue in order. If the worker cannot
 * start or dies, the pending writes fail over to the old in-thread write, so an
 * export never fails because of the worker. EXPORT_WORKER_DISABLED=1 turns the
 * worker off.
 */
import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";
import type ExcelJS from "exceljs";

import { logger } from "../logger";

// Runs in the worker as CommonJS. ExcelJS's model setter reads merges from
// `mergeCells` while the getter writes them to `merges`, so they are carried over.
// It also drops the style of the covered cells of a merge, and with it the
// block's right and bottom border, so those styles are put back.
const WORKER_SOURCE = `
const { parentPort, workerData } = require("node:worker_threads");
const ExcelJS = require(workerData.exceljsPath);
parentPort.on("message", async ({ id, model }) => {
  try {
    for (const sheet of model.worksheets || []) sheet.mergeCells = sheet.merges;
    const workbook = new ExcelJS.Workbook();
    workbook.model = model;
    for (const sheet of model.worksheets || [])
      for (const row of sheet.rows || [])
        for (const cell of row.cells)
          if (cell.type === ExcelJS.ValueType.Merge) workbook.getWorksheet(sheet.name).getCell(cell.address).style = cell.style;
    const written = await workbook.xlsx.writeBuffer();
    const bytes = new Uint8Array(written.buffer, written.byteOffset, written.byteLength).slice();
    parentPort.postMessage({ id, bytes }, [bytes.buffer]);
  } catch (error) {
    parentPort.postMessage({ id, error: String((error && error.stack) || error) });
  }
});
`;

interface Pending {
  resolve: (bytes: Buffer) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, Pending>();
const stats = { workerWrites: 0, threadWrites: 0 };

/** How many workbooks were written on the worker and on the request thread (for health checks and tests). */
export function workbookWorkerStats(): Readonly<typeof stats> {
  return { ...stats };
}

function failAll(error: Error) {
  for (const entry of pending.values()) entry.reject(error);
  pending.clear();
}

function startWorker(): Worker {
  const exceljsPath = createRequire(import.meta.url).resolve("exceljs");
  const started = new Worker(WORKER_SOURCE, { eval: true, workerData: { exceljsPath } });
  started.unref();
  started.on("message", (message: { id: number; bytes?: Uint8Array; error?: string }) => {
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.bytes) entry.resolve(Buffer.from(message.bytes.buffer, message.bytes.byteOffset, message.bytes.length));
    else entry.reject(new Error(message.error || "Workbook worker failed"));
  });
  started.on("error", (error) => {
    logger.error("Workbook worker crashed", { module: "export-worker", error });
    worker = null;
    failAll(error);
  });
  started.on("exit", (code) => {
    if (worker === started) worker = null;
    if (pending.size > 0) failAll(new Error(`Workbook worker exited with code ${code}`));
  });
  return started;
}

export function workbookWorkerEnabled(): boolean {
  return process.env.EXPORT_WORKER_DISABLED !== "1";
}

async function writeInWorker(workbook: ExcelJS.Workbook): Promise<Buffer> {
  worker ??= startWorker();
  const id = ++nextId;
  const active = worker;
  return new Promise<Buffer>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    // The model is plain data (cells, styles, media bytes); postMessage clones it.
    active.postMessage({ id, model: workbook.model });
  });
}

async function writeInThread(workbook: ExcelJS.Workbook): Promise<Buffer> {
  stats.threadWrites += 1;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** The workbook's XLSX bytes, serialised on the worker thread (in-thread if the worker is unavailable). */
export async function writeWorkbookBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  if (!workbookWorkerEnabled()) return writeInThread(workbook);
  try {
    const bytes = await writeInWorker(workbook);
    stats.workerWrites += 1;
    return bytes;
  } catch (error) {
    logger.warn("Workbook worker unavailable; writing on the request thread", { module: "export-worker", error });
    return writeInThread(workbook);
  }
}

/** Stops the worker (tests and graceful shutdown). */
export async function stopWorkbookWorker(): Promise<void> {
  const active = worker;
  worker = null;
  if (active) await active.terminate();
}
