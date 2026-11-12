"use client";

import { useState } from "react";
import { FileDown, FileJson, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { InspectionReport } from "@/types/inspection";
import { downloadBlob, safeFileStem } from "@/utils/download";

export function ExportButtons({ report }: { report: InspectionReport }) {
  const [busy, setBusy] = useState(false);
  const stem = `pixelproof-${safeFileStem(report.file.name)}-${report.id.slice(0, 8)}`;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        disabled={busy}
        data-testid="export-pdf"
        onClick={async () => {
          setBusy(true);
          try {
            const { generatePdfReport } = await import("@/lib/pdf/report");
            downloadBlob(await generatePdfReport(report), `${stem}.pdf`);
            toast.success("PDF report generated locally");
          } catch (e) {
            toast.error("Could not generate the PDF", { description: e instanceof Error ? e.message : String(e) });
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 className="animate-spin" /> : <FileDown />} Export PDF report
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          const { reportJson } = await import("@/lib/pdf/report");
          downloadBlob(reportJson(report), `${stem}.json`);
        }}
      >
        <FileJson /> JSON
      </Button>
    </div>
  );
}
