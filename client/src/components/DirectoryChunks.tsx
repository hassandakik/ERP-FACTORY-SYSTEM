import type { ReactNode } from "react";

const CHUNK_SIZE = 40;
type ChunkProps = {
  table?: boolean;
  columns?: number;
  /** Class for each non-table chunk wrapper (default `divide-y`), e.g. `space-y-3` for card lists. */
  chunkClassName?: string;
  render: (start: number, end: number) => ReactNode;
};

/**
 * How many rows item `index` stands for (default 1). A chunk closes once its
 * items reach CHUNK_SIZE rows, so an item that holds several rows (a customer
 * group of cards) is never split across chunks.
 */
type ItemWeight = (index: number) => number;

type ChunkRange = { start: number; end: number; weight: number };

function chunkRanges(count: number, itemWeight?: ItemWeight): ChunkRange[] {
  const ranges: ChunkRange[] = [];
  let start = 0;
  let weight = 0;
  for (let index = 0; index < count; index++) {
    weight += itemWeight ? Math.max(1, itemWeight(index)) : 1;
    if (weight >= CHUNK_SIZE || index === count - 1) {
      ranges.push({ start, end: index + 1, weight });
      start = index + 1;
      weight = 0;
    }
  }
  return ranges;
}

/** Render every supplied row, keeping the existing table and card group wrappers. */
export function DirectoryChunks({
  count,
  itemWeight,
  table,
  chunkClassName = "divide-y",
  render,
}: ChunkProps & { count: number; itemWeight?: ItemWeight }) {
  const ranges = chunkRanges(count, itemWeight);
  const rows = ranges.reduce((sum, range) => sum + range.weight, 0);
  if (rows <= CHUNK_SIZE * 3) {
    return table ? <tbody>{render(0, count)}</tbody> : <>{render(0, count)}</>;
  }

  return (
    <>
      {ranges.map(({ start, end }, index) =>
        table ? (
          <tbody key={index} data-rendered>
            {render(start, end)}
          </tbody>
        ) : (
          <div key={index} data-rendered className={chunkClassName}>
            {render(start, end)}
          </div>
        )
      )}
    </>
  );
}
