"use client";

import Link from "next/link";
import { ArrowRight, BadgeCheck, Eraser, FileSearch, FingerprintPattern, Lock, RefreshCw, ScanSearch } from "lucide-react";
import { ToolIntro } from "@/components/layout/tool-intro";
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
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { CurrentFile } from "@/components/uploader/current-file";
import { Switch } from "@/components/ui/switch";

export default function InspectPage() {
  const { original, loadOriginal, reinspectOriginal, ela, setEla, busy } = useSession();
  const report = original?.report;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ScanSearch}
        title="Inspect Image"
        description="See what an image says about itself: Content Credentials, IPTC, EXIF, XMP and generator traces, checked separately and explained in plain language."
        actions={report && <ExportButtons report={report} />}
      />

      {!original && (
        <>
          <DropZone acceptPaste onFile={(f) => void loadOriginal(f)} />
          <ToolIntro
            heading="How SynthOff inspects an image"
            points={[
              { icon: BadgeCheck, title: "Content Credentials (C2PA)", text: "Validates signed C2PA manifests with the official SDK and shows the signer, edit actions and any AI-generation claim." },
              { icon: FileSearch, title: "IPTC, EXIF and XMP", text: "Reads the IPTC Digital Source Type, camera and software fields, editing history and generator parameters, and explains what each one means." },
              { icon: Lock, title: "Private by design", text: "The file is read inside your browser. Nothing is uploaded, and a strict security policy blocks connections to other servers." },
            ]}
          />
        </>
      )}

      {original && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="space-y-4">
            <ImagePreview url={original.url} alt={`Preview of ${original.name}`} />
            <CurrentFile image={original} onReplace={(f) => void loadOriginal(f)} disabled={busy} />
            <label className="flex items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2.5 text-xs">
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
            {report && (
              <div className="rounded-xl border bg-card p-4">
                <FileInfoList file={report.file} />
              </div>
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
                <ModuleCard result={m} defaultOpen={m.status === "detected" || m.status === "inconclusive"} extra={m.id === "synthid" ? <SynthIdCheck /> : undefined} />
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
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Next step</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {[
              { href: "/", icon: FingerprintPattern, title: "Synth Off", text: "Strip every piece of metadata, Content Credentials included, and subtly disrupt the pixels." },
              { href: "/cleaner", icon: Eraser, title: "Metadata cleaner", text: "Remove only what you choose, losslessly. Content Credentials are kept." },
            ].map(({ href, icon: Icon, title, text }) => (
              <Link key={href} href={href} className="group flex items-start gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-foreground/20 hover:bg-accent/40">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-background"><Icon className="size-4" aria-hidden /></span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="flex items-center gap-1.5 text-sm font-medium">{title} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">{text}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
