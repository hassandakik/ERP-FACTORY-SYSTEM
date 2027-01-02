import { parsePersonnelCommandReceipt } from "../../services/factory-attendance/personnelSyncProtocol";
import express, { type Express, type Request, type Response, type NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { directoryBatch } from "@shared/factoryAttendanceDirectory";
import type { DirectoryOperation } from "../../services/factory-attendance/deviceDirectory";
import { pcLocalMode } from "../../offline/pcLocal/pcLocalMode";
import { validateRequest } from "../../lib/validateRequest";
import { logger } from "../../lib/logger";
import { clientAddressRateLimitKey } from "../../security/clientAddress";
import { attendanceBearer } from "../../services/factory-attendance/deviceCredential";
import { acceptCloudAttendanceDeviceRequest } from "../../services/factory-attendance/acceptDeviceRequest";
import {
  attendanceOptions,
  MAX_ATTLOG_BYTES,
  parseAttendanceLog,
  validDeviceSerial,
} from "../../services/factory-attendance/taPushProtocol";

const limiter = rateLimit({
  windowMs: 60_000,
  limit: 180,
  keyGenerator: clientAddressRateLimitKey,
  standardHeaders: true,
  legacyHeaders: false,
});

function limitAttendancePush(req: Request, res: Response, next: NextFunction) {
  return limiter(req, res, next);
}

const pushBody = express.text({ type: () => true, limit: MAX_ATTLOG_BYTES, inflate: false });
const pushInput = { body: z.string().max(MAX_ATTLOG_BYTES) };

function sendText(res: Response, status: number, value: string) {
  return res.set("Cache-Control", "no-store").status(status).type("text/plain").send(value);
}

async function handlePush(req: Request, res: Response) {
  if (pcLocalMode()) return sendText(res, 503, "Cloud attendance only");
  const serial = req.query.SN;
  const credential = attendanceBearer(req.headers.authorization);
  // Never accept an ERP session or serial alone as a device credential.
  if (!req.secure || !validDeviceSerial(serial) || !credential) return sendText(res, 401, "Unauthorized");
  const input = decodePush(req);
  if ("status" in input) return sendText(res, input.status, input.message);
  const { punches, directory } = input;
  try {
    const accepted = await acceptCloudAttendanceDeviceRequest(serial, credential, punches, directory);
    return replyToPush(req, res, serial, accepted, input);
  } catch {
    // Do not log body, headers, PINs, serial or database error details.
    logger.warn("Factory attendance push temporarily unavailable");
    return sendText(res, 503, "Retry later");
  }
}

export function registerAttendancePushRoutes(app: Express) {
  app.get(["/iclock/cdata", "/iclock/cdata.aspx"], limitAttendancePush, handlePush);
  app.post(
    ["/iclock/cdata", "/iclock/cdata.aspx"],
    limitAttendancePush,
    pushBody,
    validateRequest(pushInput),
    handlePush
  );
  app.get(["/iclock/getrequest", "/iclock/getrequest.aspx"], limitAttendancePush, handlePush);
  app.get(["/iclock/ping", "/iclock/ping.aspx"], limitAttendancePush, handlePush);
}

function decodePush(
  req: Request
):
  | { punches?: ReturnType<typeof parseAttendanceLog>; directory?: DirectoryOperation }
  | { status: number; message: string } {
  if (req.method !== "POST") {
    return devicePoll(req);
  }
  if (req.query.table === "PERSONNELINFO") return decodeInfo(req);
  if (req.query.table === "PERSONNELACK") {
    return decodeReceipt(req);
  }
  if (req.query.table !== "ATTLOG" && req.query.table !== "USERDIRECTORY")
    return { status: 415, message: "Only attendance and sanitized directory supported" };
  try {
    if (typeof req.body !== "string") return { status: 400, message: "Invalid records" };
    return req.query.table === "USERDIRECTORY"
      ? { directory: { kind: "upsert", users: directoryBatch.parse(JSON.parse(req.body)) } }
      : { punches: parseAttendanceLog(req.body) };
  } catch {
    return { status: 400, message: "Invalid records" };
  }
}
function replyToPush(
  req: Request,
  res: Response,
  serial: string,
  accepted: boolean | string,
  { punches, directory }: { punches?: ReturnType<typeof parseAttendanceLog>; directory?: DirectoryOperation }
) {
  if (!accepted) {
    return sendText(res, 401, "Unauthorized");
  }
  if (punches !== undefined) return sendText(res, 200, `OK: ${punches.length}`);
  if (directory?.kind === "upsert") return sendText(res, 200, `OK: ${directory.users.length}`);
  if (typeof accepted === "string") return sendText(res, 200, accepted);
  if (req.query.options === "all" && /\/cdata(?:\.aspx)?$/.test(req.path)) {
    return sendText(res, 200, attendanceOptions(serial));
  }
  return sendText(res, 200, "OK");
}

function decodePoll(req: Request): DirectoryOperation {
  const { userCount, firmware, personnel } = req.query;
  return {
    kind: "poll",
    personnel: personnel === "1",
    labels: req.query.labels === "1",
    count: typeof userCount === "string" && /^\d{1,5}$/.test(userCount) ? Number(userCount) : undefined,
    firmware: typeof firmware === "string" && /^[\w. -]{1,70}$/.test(firmware) ? firmware : undefined,
  };
}

function decodeReceipt(req: Request): ReturnType<typeof decodePush> {
  try {
    return { directory: { kind: "receipt", ...parsePersonnelCommandReceipt(req.body) } };
  } catch {
    return { status: 400, message: "Invalid receipt" };
  }
}

const terminalInfo = z.strictObject({
  id: z.number().int().positive(),
  count: z.number().int().nonnegative().max(1000000),
  capacity: z.number().int().positive().max(1000000),
  firmware: z.string().regex(/^[\w. +:-]{1,70}$/),
});
function decodeInfo(req: Request): ReturnType<typeof decodePush> {
  try {
    return { directory: { kind: "info", ...terminalInfo.parse(JSON.parse(req.body)) } };
  } catch {
    return { status: 400, message: "Invalid terminal information" };
  }
}

function devicePoll(req: Request): ReturnType<typeof decodePush> {
  const poll = req.query.directory === "1" && /\/getrequest(?:\.aspx)?$/.test(req.path);
  return poll ? { directory: decodePoll(req) } : {};
}
