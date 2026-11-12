export type OutputFormat = "original" | "jpeg" | "png" | "webp";

export interface CleanOptions {
  /** Remove the whole EXIF block (and XMP mirrors of EXIF). Orientation is preserved. */
  exif: boolean;
  /** Remove GPS coordinates (EXIF GPS IFD and XMP exif:GPS*). */
  gps: boolean;
  /** Remove personal author information: names, contacts, owner, device serials. */
  author: boolean;
  /** Remove non-essential XMP: editing history, ancestry, tracking IDs, thumbnails, raw settings. */
  xmpExtras: boolean;
  /** Remove all XMP properties except the Content Credentials link. */
  xmpAll: boolean;
  /** Remove IPTC-IIM and IPTC Core/Extension fields. */
  iptc: boolean;
  /** Remove comments, non-XMP text chunks and embedded EXIF thumbnails. */
  comments: boolean;
  output: OutputFormat;
  /** 0 to 1, used for lossy re-encoding only. */
  quality: number;
  /**
   * Re-encode only: downscale by 0.1% and jitter about 5% of pixels by ±1.
   * Ignored for the lossless "original" output.
   */
  pixelDisruption: boolean;
  /**
   * Re-encode only: allow processing a file that carries Content Credentials,
   * which re-encoding drops. Used by Synth Off; the Metadata Cleaner never sets it.
   */
  removeC2pa: boolean;
}

export const DEFAULT_CLEAN_OPTIONS: CleanOptions = {
  exif: false,
  gps: true,
  author: true,
  xmpExtras: false,
  xmpAll: false,
  iptc: false,
  comments: false,
  output: "original",
  quality: 0.92,
  pixelDisruption: false,
  removeC2pa: false,
};

export interface CleanCategoryInfo {
  key: keyof Omit<CleanOptions, "output" | "quality" | "pixelDisruption" | "removeC2pa">;
  label: string;
  description: string;
}

export const CLEAN_CATEGORIES: CleanCategoryInfo[] = [
  { key: "gps", label: "GPS location", description: "EXIF GPS coordinates and their XMP copies." },
  { key: "author", label: "Personal author information", description: "Artist and author names, creator contacts, camera owner, device serial numbers and maker notes. Copyright notices are kept." },
  { key: "exif", label: "All EXIF metadata", description: "The entire EXIF block (camera, exposure, dates, software) and XMP copies of EXIF. Image orientation is preserved." },
  { key: "xmpExtras", label: "Unnecessary XMP", description: "Editing history, document ancestry, tracking IDs, XMP thumbnails, fonts list and raw-processing settings." },
  { key: "xmpAll", label: "All XMP metadata", description: "Every XMP property except the link to Content Credentials (dcterms:provenance)." },
  { key: "iptc", label: "IPTC metadata", description: "IPTC-IIM records and IPTC Core/Extension fields, including Digital Source Type." },
  { key: "comments", label: "Other non-essential metadata", description: "Comments, PNG text chunks (including generation parameters) and embedded EXIF thumbnails." },
];

export interface CleanAction {
  category: string;
  description: string;
}

export interface CleanResult {
  bytes: Uint8Array;
  mimeType: string;
  extension: string;
  actions: CleanAction[];
  preserved: string[];
  warnings: string[];
  lossless: boolean;
}
