import { limitVisits, useWorkspaceMemory } from "@/hooks/use-workspace-memory";
import { useRetainedScroll } from "@/hooks/use-retained-scroll";
import { Activity, useInsertionEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Router, useLocation, useSearch } from "wouter";
import { DISCARD_VISIT, VisitContext, useActiveVisit } from "@/lib/workspace-visit";

type Visit = {
  key: string;
  path: string;
  search: string;
  children: ReactNode;
};

type Props = { children: ReactNode };

// Keep only the most recently used visits within this installation. A new
// company, role or session must never recover an old subtree.
function retain(previous: Visit[], current: Visit, discard: string | null) {
  const scope = current.key.slice(0, current.key.lastIndexOf(":") + 1);
  return [
    current,
    ...previous.filter((item) => item.key !== discard && item.key !== current.key && item.key.startsWith(scope)),
  ];
}

function VisitPage({
  visit,
  active,
  main,
  sizes,
}: {
  sizes: Map<string, number>;
  visit: Visit;
  active: boolean;
  main: HTMLElement;
}) {
  const [, navigate] = useLocation();
  const [container] = useState(() => {
    const node = document.createElement("div");
    node.style.display = "contents";
    return node;
  });

  // Park the DOM outside the document before layout effects run. Hidden
  // controls, IDs and tables cannot be found by the active page's selectors.
  useInsertionEffect(() => {
    if (!active) return;
    main.appendChild(container);
    return () => container.remove();
  }, [active, container, main]);

  // Measure once on departure, after the portal leaves the document.
  useLayoutEffect(() => {
    if (active) return;
    sizes.set(visit.key, container.getElementsByTagName("*").length);
    return () => {
      sizes.delete(visit.key);
    };
  }, [active, container, sizes, visit.key]);

  useRetainedScroll(active, visit.key, main, container);

  // A hidden Switch must never reconcile against another visit's URL.
  const router = useMemo(
    () => ({
      hook: (): [string, typeof navigate] => [visit.path, navigate],
      searchHook: () => visit.search,
    }),
    [visit.path, visit.search, navigate]
  );

  return createPortal(
    <Activity mode={active ? "visible" : "hidden"}>
      <VisitContext.Provider value={visit.key}>
        <Router {...router}>{visit.children}</Router>
      </VisitContext.Provider>
    </Activity>,
    container
  );
}

function VisitList({ children, entry, main }: Props & { entry: string; main: HTMLElement }) {
  const [path] = useLocation();
  const search = useSearch();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [sizes] = useState(() => new Map<string, number>());
  useWorkspaceMemory(setVisits);
  const [discard, setDiscard] = useState<string | null>(null);
  useLayoutEffect(() => {
    const drop = () => setDiscard(entry);
    window.addEventListener(DISCARD_VISIT, drop);
    return () => window.removeEventListener(DISCARD_VISIT, drop);
  }, [entry]);

  // Record committed elements only. The active visit always sees current
  // permission gates, props and shell data when it becomes visible again.
  useLayoutEffect(() => {
    const costs = new Map(sizes);
    setVisits((previous) => limitVisits(retain(previous, { key: entry, path, search, children }, discard), costs));
    if (discard && discard !== entry) setDiscard(null);
  }, [entry, path, search, children, discard, sizes]);
  const current = { key: entry, path, search, children };
  return retain(visits, current, discard).map((visit) => (
    <VisitPage sizes={sizes} key={visit.key} visit={visit} active={visit.key === entry} main={main} />
  ));
}

export function RetainedWorkspace({ children }: Props) {
  const entry = useActiveVisit();
  const [marker, setMarker] = useState<HTMLTemplateElement | null>(null);
  const main = marker?.parentElement;
  return (
    <>
      <template ref={setMarker} />
      {main &&
        (entry ? (
          <VisitList entry={entry} main={main}>
            {children}
          </VisitList>
        ) : (
          children
        ))}
    </>
  );
}
