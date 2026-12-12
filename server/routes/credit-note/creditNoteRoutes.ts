import type { Express } from "express";
import { registerCreditNoteCreateRoutes } from "./registerCreditNoteCreateRoutes";
import { registerCreditNoteReadRoutes } from "./registerCreditNoteReadRoutes";
import { registerCreditNoteUpdateRoutes } from "./registerCreditNoteUpdateRoutes";

export function registerCreditNoteRoutes(app: Express) {
  registerCreditNoteCreateRoutes(app);
  registerCreditNoteReadRoutes(app);
  registerCreditNoteUpdateRoutes(app);
}
