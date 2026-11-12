import { ToolFaq } from "@/components/seo/tool-faq";
import { SynthOffTool } from "@/components/tools/synth-off-tool";
import { toolMetadata } from "@/lib/page-metadata";

export const metadata = toolMetadata("synthOff");

export default function HomePage() {
  return (
    <>
      <SynthOffTool />
      <ToolFaq tool="synthOff" />
    </>
  );
}
