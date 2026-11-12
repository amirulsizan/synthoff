"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function RouteError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-lg space-y-4 py-16 text-center">
      <AlertTriangle className="mx-auto size-8 text-destructive" />
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">{error.message}</p>
      <p className="text-xs text-muted-foreground">No image data was sent anywhere. You can retry, or clear the session.</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
