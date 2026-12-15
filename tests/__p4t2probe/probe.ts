import type { Express, RequestHandler } from "express";
import type { AppDb } from "../../server/routes/shared/routeBoundaryTypes";
const chain = (value: unknown) => ({ value });
export const db = { select: () => ({ from: (table: never): unknown => chain(table) }) } as AppDb;
export const app = { post: (_path: string, ...handlers: unknown[]) => { void handlers; } } as Express;
export const app2 = { get: (_path: string, ...handlers: never[]) => { void handlers; } } as Express;
export const auth = (() => undefined) as RequestHandler;
