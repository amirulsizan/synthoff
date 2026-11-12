/**
 * Search content for each tool: title, description, share image, schema
 * features and FAQ. The visible FAQ and the FAQPage JSON-LD both read from
 * here, so they can never disagree.
 */
export type ToolKey = "synthOff" | "cleaner" | "inspect" | "convert";

export interface Faq {
  q: string;
  a: string;
}

export interface ToolSeo {
  key: ToolKey;
  /** Short name used in navigation, breadcrumbs and schema. */
  name: string;
  path: string;
  title: string;
  /** The home page uses its title as-is, without the "| SynthOff" suffix. */
  absoluteTitle?: boolean;
  description: string;
  ogImage: string;
  features: string[];
  faq: Faq[];
}

const PRIVATE = "No. Every file is processed inside your browser tab. SynthOff has no upload endpoint, and its security policy blocks connections to any other server, so your images never leave your device.";

export const TOOLS: Record<ToolKey, ToolSeo> = {
  synthOff: {
    key: "synthOff",
    name: "Synth Off",
    path: "/",
    absoluteTitle: true,
    title: "SynthOff: Remove AI Image Metadata & Content Credentials Online",
    description:
      "Strip every piece of metadata from AI-generated images, including C2PA Content Credentials, IPTC AI labels and prompts, with optional pixel disruption. Free, private, and nothing is uploaded.",
    ogImage: "/og/synth-off.png",
    features: [
      "Removes EXIF, GPS, IPTC, XMP and C2PA Content Credentials",
      "Removes AI generation prompts and parameters stored in PNG text chunks",
      "Optional pattern disruption with invisible pixel changes",
      "Exports PNG, JPEG or WebP",
      "Runs entirely in the browser",
    ],
    faq: [
      { q: "What does Synth Off remove?", a: "All metadata: EXIF (camera, dates, GPS location), IPTC (including the Digital Source Type field that marks AI images), XMP (editing history, AI tool names), C2PA Content Credentials, PNG text chunks with AI prompts and settings, comments and colour profiles. It does this by redrawing the pixels into a brand-new file." },
      { q: "Does Synth Off remove SynthID or other invisible watermarks?", a: "That isn't verified. SynthID is hidden in the pixels and is designed to survive resizing, noise and compression stronger than Synth Off's subtle pixel disruption. SynthOff can't test for it on your device. To check a file, use Google's SynthID Detector, linked from the Inspect Image tool." },
      { q: "Will Facebook or Instagram still label my image as AI?", a: "Possibly. Platforms read Content Credentials and IPTC metadata, which Synth Off removes, but they may also look for invisible watermarks or use their own detection. If your image contains AI-generated content, platform rules may still require you to disclose it." },
      { q: "Which output format should I choose?", a: "PNG is lossless and the default. JPEG and WebP make smaller files with a quality slider. Your original file is never changed; you always download a separate copy." },
      { q: "Are my images uploaded?", a: PRIVATE },
    ],
  },
  cleaner: {
    key: "cleaner",
    name: "Metadata Cleaner",
    path: "/cleaner/",
    title: "Remove Metadata from Photos: EXIF, GPS & XMP Remover",
    description:
      "Remove GPS location, author details, EXIF, XMP, IPTC and AI prompts from JPEG, PNG and WebP without re-compressing. One-click presets, free, private and runs in your browser.",
    ogImage: "/og/cleaner.png",
    features: [
      "Removes GPS location, author and device details",
      "Removes all EXIF, XMP, IPTC, comments or AI prompts",
      "Lossless: image data is copied byte for byte",
      "Keeps image orientation and Content Credentials",
      "JPEG, PNG and WebP",
    ],
    faq: [
      { q: "How do I remove the GPS location from a photo?", a: "Open the photo in the Metadata Cleaner, keep the “Personal info” preset and press Clean & download. GPS coordinates, author names and device serial numbers are removed; everything else stays." },
      { q: "Does removing metadata reduce image quality?", a: "No. In the default Original format, only the metadata blocks are rewritten and the compressed image data is copied byte for byte, so the picture is identical. Converting to another format under More options re-encodes the pixels." },
      { q: "What's the difference between the Metadata Cleaner and Synth Off?", a: "The Metadata Cleaner removes only what you choose, without touching quality, and keeps Content Credentials. Synth Off removes everything, Content Credentials included, and can subtly disrupt the pixels." },
      { q: "Why are Content Credentials kept?", a: "Content Credentials (C2PA) are a signed record of an image's origin. The Metadata Cleaner never removes or forges them, but they will no longer validate once the file has changed. Use Synth Off if you want them removed." },
      { q: "Which formats are supported?", a: "JPEG, PNG and WebP are cleaned losslessly. Other formats the browser can open can be converted to JPEG, PNG or WebP." },
      { q: "Are my photos uploaded?", a: PRIVATE },
    ],
  },
  inspect: {
    key: "inspect",
    name: "Inspect Image",
    path: "/inspect/",
    title: "AI Image Metadata Checker: C2PA, IPTC, EXIF & XMP Viewer",
    description:
      "See what an image says about itself. Read C2PA Content Credentials, the IPTC AI label, EXIF and XMP, find out why Facebook or Instagram may label it as AI, and export a PDF report. Free and private.",
    ogImage: "/og/inspect.png",
    features: [
      "Validates C2PA Content Credentials with the official SDK",
      "Reads IPTC Digital Source Type, EXIF, XMP and AI generator parameters",
      "Explains why a platform may label an image as AI",
      "Error Level Analysis for JPEG",
      "PDF and JSON reports",
    ],
    faq: [
      { q: "How can I tell if an image is AI-generated?", a: "Inspect Image reads what the file declares: Content Credentials, the IPTC Digital Source Type, editing history and generator parameters. That shows whether a tool marked the image as AI-generated. It can't judge the pixels themselves, and no metadata doesn't prove an image was made without AI." },
      { q: "Why did Facebook label my image “AI info”?", a: "Meta says it looks for industry-standard signals such as C2PA Content Credentials and IPTC metadata, as well as invisible watermarks. Inspect Image lists which of those signals are in your file and explains each one." },
      { q: "What are Content Credentials (C2PA)?", a: "A signed record embedded in the file that describes who made an image and how it was edited, including whether AI was used. SynthOff validates the signature with the official C2PA SDK, in your browser." },
      { q: "Can SynthOff detect SynthID?", a: "Not on your device. Google's SynthID detectors run only on Google's servers. The SynthID section links to Google's official checker, where you can upload the image yourself and record the result." },
      { q: "Is the image uploaded?", a: PRIVATE },
    ],
  },
  convert: {
    key: "convert",
    name: "Convert",
    path: "/convert/",
    title: "Convert JPG & PNG to WebP, PSD & AI to PNG or JPG Online",
    description:
      "Convert JPG and PNG to WebP (lossless, resized, or fit to a file size) and Photoshop PSD or Illustrator AI files to PNG or JPG. Batch conversion, free and private: nothing is uploaded.",
    ogImage: "/og/convert.png",
    features: [
      "JPG and PNG to WebP: lossless, resize, or fit to a file size",
      "Photoshop PSD and PSB to PNG or JPG",
      "Illustrator AI to PNG or JPG, one image per artboard",
      "Batch conversion with ZIP download",
      "WebP encoded with libwebp in the browser",
    ],
    faq: [
      { q: "How do I convert JPG or PNG to WebP?", a: "Drop your files into Convert, choose Lossless, Resize or Fit size, and press Convert & download. One file downloads directly; several download together as a ZIP." },
      { q: "Should I use lossless or lossy WebP?", a: "Lossless keeps every pixel and suits graphics, screenshots and PNGs. For photos, Resize or Fit size usually gives a much smaller file. A lossless WebP made from a JPG is often larger than the JPG, because it preserves the JPG's compression artifacts exactly." },
      { q: "How does “Fit size” work?", a: "You set a target such as 200 KB. SynthOff tries quality levels to find the highest that fits under the limit, and only shrinks the image's dimensions if even the lowest quality is too large." },
      { q: "Can I convert a PSD to PNG without Photoshop?", a: "Yes. SynthOff uses the flattened image that Photoshop stores inside the file. Files saved with “Maximize Compatibility” turned off may not contain one; re-save with it on." },
      { q: "Can I convert an Illustrator AI file to PNG or JPG?", a: "Yes, if it was saved with “Create PDF Compatible File” turned on (Illustrator's default). Each artboard becomes its own image at 1×, 2× or 4× size, with a transparent background for PNG." },
      { q: "Are my files uploaded?", a: PRIVATE },
    ],
  },
};

export const TOOL_ORDER: ToolKey[] = ["synthOff", "cleaner", "inspect", "convert"];
