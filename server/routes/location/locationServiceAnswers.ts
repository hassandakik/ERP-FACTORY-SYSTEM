// How the location routes hand the session to the location services and answer their refusals.
import type { Request, Response } from "express";
import { LocationServiceError, type LocationActor } from "../../services/locations/locationServiceError";
import { getSessionUserId } from "../../lib/requestContext";

/** The signed-in user, as the location services record them in audit rows. */
export function locationActor(req: Request): LocationActor {
  return { userId: getSessionUserId(req), username: req.session.username || "unknown" };
}

/** Answers a location service refusal and returns true; returns false for any other error. */
export function answerLocationRefusal(res: Response, error: unknown): boolean {
  if (!(error instanceof LocationServiceError)) return false;
  res.status(error.statusCode).json(error.body());
  return true;
}
