import type { ReactNode } from "react";
import { ToolFaq } from "@/components/seo/tool-faq";
import { toolMetadata } from "@/lib/page-metadata";

export const metadata = toolMetadata("cleaner");

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <ToolFaq tool="cleaner" />
    </>
  );
}
