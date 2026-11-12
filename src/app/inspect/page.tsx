"use client";

import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { DropZone } from "@/components/uploader/drop-zone";
import { useSession } from "@/components/session/session-provider";
import { ImagePreview } from "@/components/image-preview/image-preview";
import { FileInfoList } from "@/components/image-preview/file-info";
import { ProgressCard } from "@/components/inspection-results/progress-card";
import { AssessmentCard } from "@/components/inspection-results/assessment-card";
import { ModuleCard } from "@/components/inspection-results/module-card";
import { SynthIdCheck } from "@/components/inspection-results/synthid-check";
import { InvestigationPanel } from "@/components/inspection-results/investigation-panel";
import { PixelPanel } from "@/components/inspection-results/pixel-panel";
import { MetadataExplorer } from "@/components/metadata-viewer/metadata-explorer";
import { ExportButtons } from "@/components/report/export-buttons";
import { ErrorBoundary } from "@/components/layout/error-boundary";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export default function InspectPage() {
  const { original, loadOriginal, reinspectOriginal, ela, setEla, busy } = useSession();
  const report = original?.report;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Inspect Image</h1>
          <p className="text-sm text-muted-foreground">Six modules check the file separately. Each one lists what it found and anything it couldn&apos;t check.</p>
        </div>
        {report && <ExportButtons report={report} />}
      </header>

      {!original && (
        <DropZone acceptPaste onFile={(f) => void loadOriginal(f)} />
      )}

      {original && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="space-y-4">
            <ImagePreview url={original.url} alt={`Preview of ${original.name}`} />
            {report && (
              <div className="rounded-xl border bg-card p-4">
                <FileInfoList file={report.file} />
              </div>
            )}
            <DropZone compact title="Inspect another image" hint="Drop or click to replace" onFile={(f) => void loadOriginal(f)} disabled={busy} />
            <label className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-xs">
              <span>
                <span className="font-medium">Error Level Analysis</span>
                <span className="block text-muted-foreground">JPEG only. Re-saves the image locally to visualise compression differences.</span>
              </span>
              <span className="flex items-center gap-2">
                <Switch checked={ela} onCheckedChange={setEla} aria-label="Error Level Analysis" />
                {report && (
                  <Button size="xs" variant="outline" onClick={() => void reinspectOriginal()} disabled={busy}>
                    <RefreshCw /> Re-run
                  </Button>
                )}
              </span>
            </label>
          </div>

          <div className="min-w-0 space-y-4">
            {original.status === "inspecting" && <ProgressCard progress={original.progress} />}
            {original.status === "error" && (
              <Alert variant="destructive" data-testid="inspection-error">
                <AlertTitle>This file could not be inspected</AlertTitle>
                <AlertDescription>{original.error}</AlertDescription>
              </Alert>
            )}
            {report && (
              <ErrorBoundary label="Assessment">
                <AssessmentCard report={report} />
              </ErrorBoundary>
            )}
          </div>
        </div>
      )}

      {report && original && (
        <Tabs defaultValue="results" className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="results">Detection results</TabsTrigger>
            <TabsTrigger value="facebook" data-testid="tab-facebook">Why did Facebook label my image as AI?</TabsTrigger>
            <TabsTrigger value="metadata">Metadata explorer</TabsTrigger>
            <TabsTrigger value="pixels">Pixel analysis</TabsTrigger>
          </TabsList>
          <TabsContent value="results" className="space-y-3">
            {report.modules.map((m) => (
              <ErrorBoundary key={m.id} label={m.title}>
                <ModuleCard result={m} defaultOpen={m.status === "detected" || m.status === "inconclusive" || m.id === "synthid"} extra={m.id === "synthid" ? <SynthIdCheck /> : undefined} />
              </ErrorBoundary>
            ))}
          </TabsContent>
          <TabsContent value="facebook">
            <ErrorBoundary label="Investigation">
              <InvestigationPanel report={report} />
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="metadata">
            <ErrorBoundary label="Metadata explorer">
              <MetadataExplorer report={report} />
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="pixels">
            <ErrorBoundary label="Pixel analysis">
              <PixelPanel report={report} originalUrl={original.url} />
            </ErrorBoundary>
          </TabsContent>
        </Tabs>
      )}

      {report && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
          <div>
            <p className="text-sm font-medium">Prepare a copy for publishing</p>
            <p className="text-xs text-muted-foreground">Remove location, personal or unnecessary metadata from a separate file. The original stays unchanged.</p>
          </div>
          <Link href="/cleaner" className={buttonVariants({ size: "sm" })}>Metadata cleaner <ArrowRight /></Link>
        </div>
      )}
    </div>
  );
}
