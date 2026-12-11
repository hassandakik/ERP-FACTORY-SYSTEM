// Extracted from ./WhatsAppModal.tsx
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ActionsHead } from "./ActionsHead";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Eye, RefreshCw } from "lucide-react";
import type { WaFileWithChecked } from "../types";

const fileCheckbox = (f: { id: string; name: string }) => ({
  "aria-label": f.name,
  "data-testid": `checkbox-file-${f.id}`,
});

export function WhatsAppModalFileList({
  checkedCount,
  handleRefresh,
  files,
  toggleFile,
}: {
  checkedCount: number;
  handleRefresh: () => void;
  files: WaFileWithChecked[];
  toggleFile: (id: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Files to Include ({checkedCount} selected)
        </p>
        <Button size="sm" variant="ghost" onClick={handleRefresh} data-testid="button-refresh-files">
          <RefreshCw className="h-3.5 w-3.5 me-1" /> Refresh Files
        </Button>
      </div>
      <div className="border rounded-md overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-xs">Send</TableHead>
              <TableHead className="text-xs">File Name</TableHead>
              <TableHead className="text-xs">Type</TableHead>
              <TableHead className="text-xs">Source</TableHead>
              <ActionsHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {files.map((f) => (
              <TableRow
                key={f.id}
                data-testid={`row-wa-file-${f.id}`}
                className={!f.checked || !f.available ? "opacity-50" : ""}
              >
                <TableCell>
                  <Checkbox
                    checked={f.checked && f.available}
                    disabled={!f.available}
                    onCheckedChange={() => f.available && toggleFile(f.id)}
                    {...fileCheckbox(f)}
                  />
                </TableCell>
                <TableCell className="text-sm font-medium">
                  {f.name}
                  {!f.available && f.unavailableReason && (
                    <span className="ms-2 text-xs text-muted-foreground italic">({f.unavailableReason})</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="text-xs">
                    {f.fileType}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{f.source}</TableCell>
                <TableCell>
                  {f.available && f.fileUrl && (
                    <Button size="icon" variant="ghost" asChild>
                      <a href={f.fileUrl} target="_blank" rel="noreferrer" aria-label="View document">
                        <Eye className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
