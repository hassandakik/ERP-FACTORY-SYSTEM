import { type Express } from "express";
import { registerAllPosRoutes } from "./index";

export function registerPosRoutes(app: Express): void {
  registerAllPosRoutes(app);
}
