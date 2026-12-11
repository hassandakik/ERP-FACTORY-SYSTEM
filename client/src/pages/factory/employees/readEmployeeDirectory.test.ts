import { describe, expect, it } from "vitest";
import { readEmployeeDirectory } from "./readEmployeeDirectory";

const response = (body: unknown, more?: string) =>
  new Response(JSON.stringify(body), { headers: more === undefined ? {} : { "X-Has-More": more } });

describe("readEmployeeDirectory", () => {
  it("uses every structured page when the legacy list is capped", async () => {
    const calls: string[] = [];
    const result = await readEmployeeDirectory<{ id: number }>("/employees", async (url) => {
      calls.push(url);
      if (calls.length === 1) return response([{ id: 1 }], "true");
      return response({ items: [{ id: calls.length - 1 }], total: 2, limit: 1,
        page: calls.length - 1, hasMore: calls.length === 2 });
    });
    expect(calls).toEqual(["/employees", "/employees?page=1&limit=250", "/employees?page=2&limit=250"]);
    expect(result).toEqual({ rows: [{ id: 1 }, { id: 2 }], complete: true });
  });

  it("keeps a duplicate page chain explicitly incomplete", async () => {
    let call = 0;
    const result = await readEmployeeDirectory<{ id: number }>("/employees", async () => {
      call++;
      return call === 1 ? response([{ id: 1 }], "true") :
        response({ items: [{ id: 1 }], total: 2, limit: 1, page: call - 1, hasMore: call === 2 });
    });
    expect(result).toEqual({ rows: [{ id: 1 }], complete: false });
  });

  it("requires an explicit completeness indication for legacy responses", async () => {
    expect(await readEmployeeDirectory("/employees", async () => response([{ id: 1 }]))).toEqual({ rows: [{ id: 1 }], complete: false });
    expect(await readEmployeeDirectory("/employees", async () => response([{ id: 1 }], "false"))).toEqual({ rows: [{ id: 1 }], complete: true });
  });
});
