import { AppModeProvider } from "@/contexts/AppModeContext";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useAppNavigation } from "@/app/useAppNavigation";
import { useWorkspaceNavigationHistory } from "@/app/useWorkspaceNavigationHistory";
import { WorkspaceRouteBoundary } from "@/components/ui/workspace-route-boundary";
import { HorizontalScrollRegion } from "@/components/ui/responsive-accessibility";
import { Table } from "@/components/ui/table";
import { PageHeader } from "@/components/PageHeader";
import { useHistoryViewState } from "@/hooks/use-history-view-state";
import { useMobilePerformanceLifecycle } from "@/hooks/use-mobile-performance-lifecycle";
import { defined } from "@shared/defined";

const client = new QueryClient({
  defaultOptions: { queries: { refetchOnMount: false, refetchOnReconnect: false, retry: false, staleTime: Infinity } },
});
let reads = 0;

function Records({ path }: { path: string }) {
  const [filter, setFilter] = useHistoryViewState("search", "");
  const [page, setPage] = useHistoryViewState("page", 1);
  const [expanded, setExpanded] = useHistoryViewState("expanded", false);
  const { data } = useQuery({
    queryKey: ["workspace-records", path],
    queryFn: async () => {
      reads++;
      if (!navigator.onLine) throw new Error("Unexpected offline read");
      return Array.from({ length: path === "/stock" ? 1500 : 100 }, (_, index) => index);
    },
  });
  if (!data) return <p aria-busy="true">Loading records</p>;
  return (
    <>
      <input id="filter" value={filter} onChange={(event) => setFilter(event.target.value)} />
      <button id="page" onClick={() => setPage(page + 1)}>
        {page}
      </button>
      <button id="group" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        Group
      </button>
      <div style={{ height: 180 }} />
      <HorizontalScrollRegion label="Report periods">
        <div style={{ width: 2400 }}>Periods</div>
      </HorizontalScrollRegion>
      <Table historyScrollKey="records" maxHeight="180px" minimumWidth="2400px">
        <tbody>
          {expanded && (
            <tr>
              <td>Expanded</td>
            </tr>
          )}
          {data.map((id) => (
            <tr key={id} data-row-id={id}>
              <td>{path}</td>
              <td>{page * data.length + id}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      <output id="reads">{reads}</output>
      <div style={{ height: 800 }} />
    </>
  );
}

function Workspace() {
  const [path] = useLocation();
  const mode = path.startsWith("/factory/") ? "factory" : path.startsWith("/properties/") ? "properties" : "erp";
  useMobilePerformanceLifecycle();
  useWorkspaceNavigationHistory(path, { id: 1, role: path.startsWith("/pos") ? "POS" : "Owner" }, { id: 7 });
  useAppNavigation();
  return (
    <AppModeProvider mode={mode}>
      <Link id="open" href={path + "/detail?source=list#record"}>
        Open
      </Link>
      <main tabIndex={-1} id="main-content">
        <WorkspaceRouteBoundary resetKey={path} loadingTitle="Loading" loadingDescription="Please wait">
          {path.endsWith("/detail") ? <PageHeader title="Record" /> : <Records path={path} />}
        </WorkspaceRouteBoundary>
      </main>
    </AppModeProvider>
  );
}

createRoot(defined(document.getElementById("app"), "app root")).render(
  <QueryClientProvider client={client}>
    <Workspace />
  </QueryClientProvider>
);
