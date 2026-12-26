import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { usePrintingAllRows } from "./PrintAllRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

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

type DirectoryChunkProps = ChunkProps & {
  start: number;
  end: number;
  weight: number;
  forceVisible: boolean;
  rowHeight: number;
  measureRowHeight: (height: number) => void;
  onFocus: (start: number) => void;
};

function DirectoryChunk({
  start,
  end,
  weight,
  forceVisible,
  rowHeight,
  measureRowHeight,
  onFocus,
  table,
  columns,
  chunkClassName = "divide-y",
  render,
}: DirectoryChunkProps) {
  const ref = useRef<HTMLElement | null>(null);
  const attach = useCallback((element: HTMLElement | null) => {
    ref.current = element;
  }, []);
  const [nearby, setNearby] = useState(start === 0 || typeof IntersectionObserver === "undefined");
  const height = useRef(0);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (element.hasAttribute("data-rendered")) height.current = entry.boundingClientRect.height;
        setNearby(entry.isIntersecting);
      },
      { rootMargin: "0px 0px 800px 0px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const visible = nearby || forceVisible;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!visible || !element || start !== 0) return;
    const measure = () => {
      const height = element.getBoundingClientRect().height;
      if (height > 0) measureRowHeight(height / weight);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible, start, weight, measureRowHeight]);
  const focus = () => onFocus(start);
  const spacerHeight = height.current || weight * rowHeight;
  if (table) {
    return (
      <tbody onFocusCapture={focus} ref={attach} data-rendered={visible || undefined}>
        {visible ? (
          render(start, end)
        ) : (
          <tr aria-hidden="true">
            <td colSpan={columns} style={{ height: spacerHeight, padding: 0, border: 0 }} />
          </tr>
        )}
      </tbody>
    );
  }
  return (
    <div
      onFocusCapture={focus}
      ref={attach}
      data-rendered={visible || undefined}
      className={chunkClassName}
      style={visible ? undefined : { height: spacerHeight }}
    >
      {visible && render(start, end)}
    </div>
  );
}

/** Mount nearby chunks while keeping native page/table scrolling and variable row heights. */
export function DirectoryChunks({
  count,
  itemWeight,
  ...props
}: ChunkProps & { count: number; itemWeight?: ItemWeight }) {
  const { t } = useModuleTranslation(panelsCatalog);
  const [printing, setPrinting] = useState(false);
  const printingAll = usePrintingAllRows();
  const [rowHeight, setRowHeight] = useState(40);
  const [showAll, setShowAll] = useState(false);
  const [focusedStart, setFocusedStart] = useState<number | null>(null);
  useEffect(() => {
    const beforePrint = () => flushSync(() => setPrinting(true));
    const afterPrint = () => setPrinting(false);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, []);
  const ranges = chunkRanges(count, itemWeight);
  const focusedChunk = focusedStart === null ? -1 : ranges.findIndex((range) => range.start === focusedStart);
  const rows = ranges.reduce((sum, range) => sum + range.weight, 0);
  if (rows <= CHUNK_SIZE * 3) {
    return props.table ? <tbody>{props.render(0, count)}</tbody> : <>{props.render(0, count)}</>;
  }
  const control = (
    <button
      type="button"
      className="px-3 py-1 text-xs font-medium text-primary underline print:hidden"
      aria-pressed={showAll}
      onClick={() => setShowAll((value) => !value)}
    >
      {showAll ? t("panels.showNearbyRows") : t("panels.showAllRows", { rows })}
    </button>
  );
  return (
    <>
      {props.table ? (
        <tbody className="print:hidden">
          <tr>
            <td colSpan={props.columns}>{control}</td>
          </tr>
        </tbody>
      ) : (
        control
      )}
      {ranges.map((range, i) => (
        <DirectoryChunk
          key={i}
          start={range.start}
          end={range.end}
          weight={range.weight}
          rowHeight={rowHeight}
          measureRowHeight={setRowHeight}
          onFocus={setFocusedStart}
          forceVisible={
            printing || printingAll || showAll || (focusedStart !== null && Math.abs(i - focusedChunk) <= 1)
          }
          {...props}
        />
      ))}
    </>
  );
}
