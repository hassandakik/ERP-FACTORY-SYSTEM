import express, { type Express, type Request, type Response, type NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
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
  if (req.method === "POST" && req.query.table !== "ATTLOG") {
    return sendText(res, 415, "Only ATTLOG supported");
  }
  let punches;
  if (req.method === "POST") {
    try {
      if (typeof req.body !== "string") return sendText(res, 400, "Invalid ATTLOG");
      punches = parseAttendanceLog(req.body);
    } catch {
      return sendText(res, 400, "Invalid ATTLOG");
    }
  }
  try {
    if (!(await acceptCloudAttendanceDeviceRequest(serial, credential, punches))) {
      return sendText(res, 401, "Unauthorized");
    }
    if (punches !== undefined) return sendText(res, 200, `OK: ${punches.length}`);
    if (req.query.options === "all" && /\/cdata(?:\.aspx)?$/.test(req.path)) {
      return sendText(res, 200, attendanceOptions(serial));
    }
    return sendText(res, 200, "OK");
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
