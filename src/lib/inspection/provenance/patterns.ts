/**
 * Known software identifiers and AI-generation metadata patterns.
 *
 * Categories are deliberately conservative:
 *  - "ai-generator": a tool whose primary purpose is generating images with AI.
 *    Seeing its name in a Software/CreatorTool field is a meaningful signal.
 *  - "editor": general-purpose creative software. Many editors now include
 *    optional generative features, but the presence of the name alone says
 *    nothing about whether those features were used.
 */

export type GeneratorCategory = "ai-generator" | "editor";

export interface GeneratorPattern {
  id: string;
  name: string;
  category: GeneratorCategory;
  pattern: RegExp;
  note?: string;
}

export const GENERATOR_PATTERNS: GeneratorPattern[] = [
  { id: "midjourney", name: "Midjourney", category: "ai-generator", pattern: /\bmidjourney\b/i },
  { id: "dalle", name: "OpenAI DALL·E", category: "ai-generator", pattern: /\bdall[\s·.-]?e\b/i },
  { id: "openai-image", name: "OpenAI image generation", category: "ai-generator", pattern: /\b(gpt-image|gpt-4o image|chatgpt image|openai\s+(api|image))\b/i },
  { id: "stable-diffusion", name: "Stable Diffusion", category: "ai-generator", pattern: /\b(stable[\s-]?diffusion|sdxl|sd3(\.5)?|stability\s?ai)\b/i },
  { id: "firefly", name: "Adobe Firefly", category: "ai-generator", pattern: /\b(adobe\s+)?firefly\b/i },
  { id: "imagen", name: "Google Imagen", category: "ai-generator", pattern: /\bimagen\b/i },
  { id: "gemini", name: "Google Gemini", category: "ai-generator", pattern: /\bgemini\b/i },
  { id: "google-ai", name: "Google AI", category: "ai-generator", pattern: /\b(made|edited|created)\s+with\s+google\s+ai\b/i },
  { id: "leonardo", name: "Leonardo.Ai", category: "ai-generator", pattern: /\bleonardo\.?ai\b/i },
  { id: "ideogram", name: "Ideogram", category: "ai-generator", pattern: /\bideogram\b/i },
  { id: "novelai", name: "NovelAI", category: "ai-generator", pattern: /\bnovel\s?ai\b/i },
  { id: "comfyui", name: "ComfyUI", category: "ai-generator", pattern: /\bcomfy\s?ui\b/i },
  { id: "automatic1111", name: "AUTOMATIC1111 / Forge", category: "ai-generator", pattern: /\b(automatic1111|stable-diffusion-webui|sd-webui|webui forge)\b/i },
  { id: "invokeai", name: "InvokeAI", category: "ai-generator", pattern: /\binvoke\s?ai\b/i },
  { id: "fooocus", name: "Fooocus", category: "ai-generator", pattern: /\bfooocus\b/i },
  { id: "flux", name: "FLUX (Black Forest Labs)", category: "ai-generator", pattern: /\b(flux\.1|flux[\s-](pro|dev|schnell|kontext)|black\s?forest\s?labs)\b/i },
  { id: "runway", name: "Runway", category: "ai-generator", pattern: /\brunway\s?(ml|gen-?\d)\b/i },
  { id: "bing-creator", name: "Bing Image Creator", category: "ai-generator", pattern: /\bbing\s+image\s+creator\b/i },
  { id: "designer", name: "Microsoft Designer / Copilot", category: "ai-generator", pattern: /\b(microsoft\s+designer|copilot\s+designer)\b/i },
  { id: "meta-ai", name: "Meta AI (Imagine)", category: "ai-generator", pattern: /\b(imagined\s+with\s+ai|meta\s+ai)\b/i },
  { id: "grok", name: "xAI Grok / Aurora", category: "ai-generator", pattern: /\b(grok|xai\s+aurora)\b/i },
  { id: "krea", name: "Krea", category: "ai-generator", pattern: /\bkrea\.?ai\b/i },
  { id: "playground", name: "Playground AI", category: "ai-generator", pattern: /\bplayground\s?ai\b/i },
  { id: "nightcafe", name: "NightCafe", category: "ai-generator", pattern: /\bnightcafe\b/i },
  { id: "recraft", name: "Recraft", category: "ai-generator", pattern: /\brecraft(\.ai)?\b/i },
  { id: "canva-magic-media", name: "Canva Magic Media", category: "ai-generator", pattern: /\b(magic\s+media|dream\s+lab)\b/i },

  { id: "photoshop", name: "Adobe Photoshop", category: "editor", pattern: /\bphotoshop\b/i, note: "Photoshop offers optional generative features (e.g. Generative Fill). Use of those features is normally recorded in Content Credentials or IPTC fields, not in the software name." },
  { id: "illustrator", name: "Adobe Illustrator", category: "editor", pattern: /\billustrator\b/i },
  { id: "lightroom", name: "Adobe Lightroom", category: "editor", pattern: /\blightroom\b/i },
  { id: "indesign", name: "Adobe InDesign", category: "editor", pattern: /\bindesign\b/i },
  { id: "express", name: "Adobe Express", category: "editor", pattern: /\badobe\s+express\b/i },
  { id: "figma", name: "Figma", category: "editor", pattern: /\bfigma\b/i },
  { id: "canva", name: "Canva", category: "editor", pattern: /\bcanva\b/i },
  { id: "affinity", name: "Affinity", category: "editor", pattern: /\baffinity\s+(photo|designer|publisher)\b/i },
  { id: "gimp", name: "GIMP", category: "editor", pattern: /\bgimp\b/i },
  { id: "inkscape", name: "Inkscape", category: "editor", pattern: /\binkscape\b/i },
  { id: "krita", name: "Krita", category: "editor", pattern: /\bkrita\b/i },
  { id: "procreate", name: "Procreate", category: "editor", pattern: /\bprocreate\b/i },
  { id: "sketch", name: "Sketch", category: "editor", pattern: /\bsketch\s+\d|bohemian coding\b/i },
  { id: "pixelmator", name: "Pixelmator", category: "editor", pattern: /\bpixelmator\b/i },
  { id: "capture-one", name: "Capture One", category: "editor", pattern: /\bcapture\s+one\b/i },
  { id: "picsart", name: "Picsart", category: "editor", pattern: /\bpicsart\b/i },
  { id: "snapseed", name: "Snapseed", category: "editor", pattern: /\bsnapseed\b/i },
  { id: "luminar", name: "Luminar", category: "editor", pattern: /\bluminar\b/i },
  { id: "darktable", name: "darktable", category: "editor", pattern: /\bdarktable\b/i },
  { id: "imagemagick", name: "ImageMagick", category: "editor", pattern: /\bimagemagick\b/i },
];

export interface GeneratorMatch {
  pattern: GeneratorPattern;
  text: string;
}

export function matchGenerators(text: string | undefined | null): GeneratorMatch[] {
  if (!text) return [];
  const sample = text.length > 4000 ? text.slice(0, 4000) : text;
  return GENERATOR_PATTERNS.filter((p) => p.pattern.test(sample)).map((pattern) => ({ pattern, text: sample }));
}

export interface GenerationParameters {
  tool: string;
  evidence: string;
}

/**
 * Detect diffusion-model parameter blocks (prompt / sampler / seed / CFG),
 * as written by popular local generation front-ends.
 */
export function detectGenerationParameters(keyword: string, text: string): GenerationParameters | null {
  const k = keyword.toLowerCase();
  if (k === "parameters" && /(steps:\s*\d+|sampler:|cfg scale:|seed:\s*\d+)/i.test(text)) {
    return { tool: "AUTOMATIC1111 / Forge / SD.Next", evidence: `PNG "parameters" text with sampler settings` };
  }
  if ((k === "prompt" || k === "workflow") && /"class_type"|"nodes"\s*:|KSampler|CheckpointLoader/i.test(text)) {
    return { tool: "ComfyUI", evidence: `PNG "${keyword}" text containing a ComfyUI node graph` };
  }
  if (k === "invokeai_metadata" || k === "sd-metadata" || k === "dream" || k === "invokeai_graph") {
    return { tool: "InvokeAI", evidence: `PNG "${keyword}" text chunk` };
  }
  if (k === "fooocus_scheme" || (k === "parameters" && /fooocus/i.test(text))) {
    return { tool: "Fooocus", evidence: `PNG "${keyword}" text chunk` };
  }
  if (k === "comment" && /"(n_samples|uc|steps|sampler|noise_schedule)"\s*:/i.test(text)) {
    return { tool: "NovelAI", evidence: `PNG "Comment" text with generation settings` };
  }
  if (k === "generation_data" || k === "sd_metadata") {
    return { tool: "Diffusion front-end", evidence: `PNG "${keyword}" text chunk` };
  }
  // Generic: an A1111-style parameter block embedded anywhere (EXIF UserComment, JPEG COM…)
  if (/negative prompt:/i.test(text) && /steps:\s*\d+/i.test(text) && /(sampler|cfg scale)/i.test(text)) {
    return { tool: "Stable Diffusion front-end", evidence: "Text block with prompt, sampler and step settings" };
  }
  return null;
}

/** Truncate long values for display. */
export function clip(text: string, max = 160): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}
