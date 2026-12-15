import { useWorkspaceRefresh } from "@/hooks/use-workspace-refresh";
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

function capacity() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (memory !== undefined) return memory <= 2 ? 3 : memory <= 4 ? 4 : 7;
  return window.matchMedia?.("(pointer: coarse)").matches ? 3 : 5;
}

// Keep only the most recently used visits within this installation. A new
// company, role or session must never recover an old subtree.
function retain(previous: Visit[], current: Visit, discard: string | null) {
  const scope = current.key.slice(0, current.key.lastIndexOf(":") + 1);
  return [
    current,
    ...previous.filter((item) => item.key !== discard && item.key !== current.key && item.key.startsWith(scope)),
  ].slice(0, capacity());
}

function VisitPage({ visit, active, main }: { visit: Visit; active: boolean; main: HTMLElement }) {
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
  const [discard, setDiscard] = useState<string | null>(null);
  useLayoutEffect(() => {
    const drop = () => setDiscard(entry);
    window.addEventListener(DISCARD_VISIT, drop);
    return () => window.removeEventListener(DISCARD_VISIT, drop);
  }, [entry]);

  // Record committed elements only. The active visit always sees current
  // permission gates, props and shell data when it becomes visible again.
  useLayoutEffect(() => {
    setVisits((previous) => retain(previous, { key: entry, path, search, children }, discard));
    if (discard && discard !== entry) setDiscard(null);
  }, [entry, path, search, children, discard]);
  const current = { key: entry, path, search, children };
  return retain(visits, current, discard).map((visit) => (
    <VisitPage key={visit.key} visit={visit} active={visit.key === entry} main={main} />
  ));
}

export function RetainedWorkspace({ children }: Props) {
  useWorkspaceRefresh();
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
