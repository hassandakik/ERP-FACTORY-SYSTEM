import { describe, expect, it, vi } from "vitest";
import { createOrderedLabelPrintQueue } from "./baleLabelPrintQueue";

function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe("ordered continuous label printing", () => {
  it("renders one batch ahead while the previous submits, without reordering or opening an unbounded number of renderers", async () => {
    const queue = createOrderedLabelPrintQueue<number>();
    const rendering = [gate(), gate(), gate(), gate()];
    const sending = [gate(), gate(), gate(), gate()];
    const prepared: number[] = [],
      submitted: number[] = [];
    const runs = rendering.map((render, index) =>
      queue.enqueue(
        async () => {
          prepared.push(index);
          await render.promise;
          return index;
        },
        async (result) => {
          expect(result).toEqual({ status: "fulfilled", value: index });
          submitted.push(index);
          await sending[index].promise;
        }
      )
    );
    await vi.waitFor(() => expect(prepared).toEqual([0]));
    rendering[0].release();
    await vi.waitFor(() => {
      expect(submitted).toEqual([0]);
      expect(prepared).toEqual([0, 1]);
    });
    rendering[1].release();
    await Promise.resolve();
    expect(prepared).toEqual([0, 1]);
    expect(submitted).toEqual([0]);
    sending[0].release();
    await vi.waitFor(() => {
      expect(submitted).toEqual([0, 1]);
      expect(prepared).toEqual([0, 1, 2]);
    });
    rendering[2].release();
    sending[1].release();
    await vi.waitFor(() => {
      expect(submitted).toEqual([0, 1, 2]);
      expect(prepared).toEqual([0, 1, 2, 3]);
    });
    rendering[3].release();
    sending[2].release();
    sending[3].release();
    await Promise.all(runs);
    expect(submitted).toEqual([0, 1, 2, 3]);
  });

  it("delivers failed preparation in order and continues after failed submission without retrying", async () => {
    const queue = createOrderedLabelPrintQueue<number>();
    const first = gate(),
      events: string[] = [];
    const one = queue.enqueue(
      async () => 1,
      async () => {
        events.push("send 1");
        await first.promise;
        throw new Error("uncertain");
      }
    );
    const rejection = expect(one).rejects.toThrow("uncertain");
    const two = queue.enqueue(
      async () => {
        throw new Error("render failed");
      },
      async (result) => {
        expect(result.status).toBe("rejected");
        events.push("fallback 2");
      }
    );
    const three = queue.enqueue(
      async () => 3,
      async (result) => {
        expect(result).toEqual({ status: "fulfilled", value: 3 });
        events.push("send 3");
      }
    );
    await vi.waitFor(() => expect(events).toEqual(["send 1"]));
    first.release();
    await Promise.all([rejection, two, three]);
    expect(events).toEqual(["send 1", "fallback 2", "send 3"]);
  });
});
