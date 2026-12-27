/** The date format a person saved in settings decides how dates read in a file they ask for. */
import { describe, expect, it } from "vitest";

import { loadFileDates } from "../server/lib/fileDates";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("the saved date format in files", () => {
  it("follows each person's choice, and is month first for someone who never chose", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      for (const id of ["file-dates-a", "file-dates-b", "file-dates-c"])
        await insert("users", { id, username: id, password: "x" });
      await insert("user_preferences", { user_id: "file-dates-a", date_format: "DD/MM/YYYY" });
      await insert("user_preferences", { user_id: "file-dates-b", date_format: "MM/DD/YYYY" });

      const day = async (userId?: string) => (await loadFileDates(userId)).day("2026-12-27");
      expect(await day("file-dates-a")).toBe("27/12/2026");
      expect(await day("file-dates-b")).toBe("12/27/2026");
      expect(await day("file-dates-c")).toBe("12/27/2026");
      expect(await day()).toBe("27 Dec 2026");
    }));
});
