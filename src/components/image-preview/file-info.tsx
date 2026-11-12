import type { FileInfo } from "@/types/inspection";
import { FORMAT_LABEL } from "@/lib/processing/format";
import { formatBytes } from "@/utils/format";
import { HashValue } from "./hash-value";

export function FileInfoList({ file }: { file: FileInfo }) {
  const rows: [string, React.ReactNode][] = [
    ["File name", <span key="n" className="break-all">{file.name}</span>],
    ["Format", `${FORMAT_LABEL[file.format]}${file.mimeType && file.mimeType !== "application/octet-stream" ? ` · ${file.mimeType}` : ""}`],
    ["Dimensions", file.width ? `${file.width} × ${file.height} px` : "Unknown"],
    ["File size", `${formatBytes(file.size)} (${file.size.toLocaleString()} bytes)`],
    ["SHA-256", <HashValue key="h" hash={file.sha256} />],
  ];
  return (
    <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
