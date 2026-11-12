import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { randomBytes } from "node:crypto";
import { writePsdUint8Array } from "ag-psd";
import { jsPDF } from "jspdf";
import { unzipSync } from "fflate";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { buildExif, buildRealJpeg, buildXmp } from "../fixtures/builders";
import { extractMetadataBlocks } from "@/lib/processing/extract";
import { parseJpeg } from "@/lib/processing/containers/jpeg";
import { parseTiff } from "@/lib/inspection/exif/tiff";
import { summarizeExif } from "@/lib/inspection/exif";
import { assertNoUploads, fileArg, recordRequests, sha256 } from "./helpers";

const FIX = join(__dirname, "..", "fixtures", "c2pa");
const c2paFixture = (name: string) => new Uint8Array(readFileSync(join(FIX, name)));
const DST = "http://cv.iptc.org/newscodes/digitalsourcetype";

/** A decodable JPEG with GPS, author and an AI Digital Source Type declaration. */
function aiDeclaredJpeg() {
  return buildRealJpeg(c2paFixture("C.jpg"), {
    exif: buildExif({ make: "Canon", model: "EOS R5", artist: "Jane Designer", software: "Adobe Photoshop 26.0", gps: { lat: 23.81, lon: 90.41 } }),
    xmp: buildXmp({ attrs: `xmp:CreatorTool="Adobe Photoshop 26.0" Iptc4xmpExt:DigitalSourceType="${DST}/compositeWithTrainedAlgorithmicMedia"` }),
  });
}

function plainPhoto() {
  return buildRealJpeg(c2paFixture("C.jpg"), {
    exif: buildExif({ make: "Sony", model: "A7 IV", artist: "Jane Designer", gps: { lat: 51.5, lon: -0.12 } }),
  });
}

/** An RGBA PNG (colour type 6) with a gradient and a semi-transparent band. */
function rgbaPng(w: number, h: number): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const td = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(td.length + 8);
    out.writeUInt32BE(data.length, 0); td.copy(out, 4); out.writeUInt32BE(crc(td), td.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 4 + 1);
    for (let x = 0; x < w; x++) {
      const i = row + 1 + x * 4;
      raw[i] = (x * 255) / Math.max(1, w - 1); raw[i + 1] = (y * 255) / Math.max(1, h - 1); raw[i + 2] = 128;
      raw[i + 3] = y < h / 4 ? 64 : 255;
    }
  }
  return new Uint8Array(Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]));
}

async function runDisruption(page: import("@playwright/test").Page, name: string, mime: string, bytes: Uint8Array, output?: RegExp) {
  await page.goto("/");
  await upload(page, name, mime, bytes);
  await expect(page.getByTestId("ns-run")).toBeEnabled();
  if (output) await page.getByRole("radio", { name: output }).click();
  // "Clean & download" downloads the copy straight away.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ns-run").click()]);
  await expect(page.getByTestId("ns-actions")).toContainText("pattern disruption");
  return { name: download.suggestedFilename(), bytes: readFileSync((await download.path())!) };
}

function scanOf(jpeg: Uint8Array) {
  return sha256(jpeg.subarray(parseJpeg(jpeg).scanStart));
}

/** The SynthID card starts collapsed when there is nothing to report. */
async function openSynthId(page: import("@playwright/test").Page) {
  const card = page.getByTestId("module-synthid");
  const toggle = card.getByRole("button").first();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

async function upload(page: import("@playwright/test").Page, name: string, mime: string, bytes: Uint8Array) {
  // The empty-state drop zone before an image is loaded, the Replace control after.
  await page.locator('[data-testid="file-input"], [data-testid="replace-input"]').first().setInputFiles(fileArg(name, mime, bytes));
}

test.describe("privacy", () => {
  test("inspection makes no uploads and no cross-origin requests", async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    await page.goto("/inspect/");
    const bytes = aiDeclaredJpeg();
    await upload(page, "poster.jpg", "image/jpeg", bytes);
    await expect(page.getByTestId("assessment")).toBeVisible();
    await expect(page.getByTestId("module-c2pa")).toContainText("No manifest detected");

    expect(assertNoUploads(requests, baseURL!)).toEqual([]);
    // The image bytes never appear as a network request.
    expect(requests.some((r) => r.url.includes("poster"))).toBe(false);
    await expect(page.getByTestId("privacy-indicator").first()).toHaveAttribute("data-ok", "true");
    await expect(page.getByTestId("privacy-indicator").first()).toContainText("100% local processing");
    // Hash computed in the browser matches the bytes we provided.
    await expect(page.getByTestId("sha256").first()).toHaveText(sha256(bytes));
  });

  test("Content-Security-Policy is delivered before scripts and as a header", async ({ page }) => {
    const res = await page.goto("/");
    expect(res?.headers()["content-security-policy"]).toContain("connect-src 'self'");
    const html = await res!.text();
    expect(html.indexOf("Content-Security-Policy")).toBeLessThan(html.indexOf("<script"));
    // A cross-origin request from page context is refused.
    const outcome = await page.evaluate(async () => {
      try {
        await fetch("https://example.com/upload", { method: "POST", body: new Blob([new Uint8Array([1, 2, 3])]) });
        return "sent";
      } catch (e) {
        return `blocked: ${(e as Error).message}`;
      }
    });
    expect(outcome).toMatch(/^blocked/);
  });
});

test.describe("inspection modules", () => {
  test("reports IPTC AI declaration, EXIF context and unavailable SynthID", async ({ page }) => {
    await page.goto("/inspect/");
    await upload(page, "poster.jpg", "image/jpeg", aiDeclaredJpeg());
    await expect(page.getByTestId("assessment")).toHaveAttribute("data-assessment", "ai-assisted");
    await expect(page.getByTestId("module-iptc")).toHaveAttribute("data-status", "detected");
    await expect(page.getByTestId("module-exif")).toHaveAttribute("data-status", "not-detected");
    await expect(page.getByTestId("module-synthid")).toHaveAttribute("data-status", "unavailable");
    await expect(page.getByTestId("module-synthid")).toContainText("Verification unavailable");
    // Links to Google's checker stay disabled until the user acknowledges the upload.
    await openSynthId(page);
    await expect(page.getByTestId("synthid-open-synthid-detector")).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText("Human verified")).toHaveCount(0);
  });

  test("validates real C2PA manifests with the WebAssembly SDK", async ({ page }) => {
    await page.goto("/inspect/");
    await upload(page, "C.jpg", "image/jpeg", c2paFixture("C.jpg"));
    await expect(page.getByTestId("module-c2pa")).toContainText(/Valid(, trusted)? manifest/);

    await upload(page, "E-sig-CA.jpg", "image/jpeg", c2paFixture("E-sig-CA.jpg"));
    await expect(page.getByTestId("module-c2pa")).toContainText("Invalid manifest");
    await expect(page.getByTestId("module-c2pa")).toHaveAttribute("data-status", "inconclusive");
  });

  test("never fetches remote manifests", async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    await page.goto("/inspect/");
    await upload(page, "cloud.jpg", "image/jpeg", c2paFixture("cloud.jpg"));
    await expect(page.getByTestId("assessment")).toBeVisible();
    expect(assertNoUploads(requests, baseURL!)).toEqual([]);
  });

  test("explains the Facebook label and exports a PDF report", async ({ page }) => {
    await page.goto("/inspect/");
    await upload(page, "poster.jpg", "image/jpeg", aiDeclaredJpeg());
    await page.getByTestId("tab-facebook").click();
    const panel = page.getByTestId("investigation");
    await expect(panel).toContainText("Why did Facebook label my image as AI?");
    await expect(panel.locator('[data-code="iptc-ai-source"]')).toBeVisible();
    await expect(panel.locator('[data-code="synthid-unavailable"]')).toBeVisible();
    await expect(panel).not.toContainText("definitely");

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-pdf").click()]);
    const pdf = readFileSync((await download.path())!);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(download.suggestedFilename()).toMatch(/^synthoff-poster-.*\.pdf$/);
  });

  test("unsupported files produce an understandable error", async ({ page }) => {
    await page.goto("/inspect/");
    await upload(page, "notes.png", "image/png", new TextEncoder().encode("this is not an image"));
    await expect(page.getByTestId("inspection-error")).toContainText("not a recognised image format");
  });
});

test("records a SynthID result from Google's checker without sending anything", async ({ page, baseURL }) => {
  const requests = recordRequests(page);
  await page.goto("/inspect/");
  await upload(page, "photo.jpg", "image/jpeg", plainPhoto());
  await expect(page.getByTestId("assessment")).toHaveAttribute("data-assessment", "unknown");
  await openSynthId(page);
  await page.getByTestId("synthid-ack").click();
  await expect(page.getByTestId("synthid-open-synthid-detector")).toHaveAttribute("href", "https://synthid.com/");
  await page.getByTestId("synthid-verdict-edited-with-google-ai").click();
  await page.getByTestId("synthid-save").click();
  await expect(page.getByTestId("module-synthid")).toHaveAttribute("data-status", "detected");
  await expect(page.getByTestId("synthid-recorded")).toContainText("recorded by you");
  await expect(page.getByTestId("assessment")).toHaveAttribute("data-assessment", "ai-assisted");
  await page.getByTestId("tab-facebook").click();
  await expect(page.locator('[data-code="synthid-checked-externally"]')).toBeVisible();
  expect(assertNoUploads(requests, baseURL!)).toEqual([]);
  expect(requests.some((r) => r.url.includes("synthid.com") || r.url.includes("google"))).toBe(false);
});

test("a recorded SynthID result survives re-inspection and carries over to a lossless copy", async ({ page }) => {
  await page.goto("/inspect/");
  await upload(page, "photo.jpg", "image/jpeg", plainPhoto());
  await openSynthId(page);
  await page.getByTestId("synthid-ack").click();
  await page.getByTestId("synthid-verdict-edited-with-google-ai").click();
  await page.getByTestId("synthid-save").click();
  await expect(page.getByTestId("assessment")).toHaveAttribute("data-assessment", "ai-assisted");

  await page.getByRole("button", { name: "Re-run" }).click();
  await expect(page.getByTestId("synthid-recorded")).toBeVisible();
  await expect(page.getByTestId("assessment")).toHaveAttribute("data-assessment", "ai-assisted");

  await page.getByRole("link", { name: /Metadata cleaner/ }).last().click();
  await page.getByTestId("run-clean").click();
  await expect(page.getByTestId("clean-actions")).toContainText("Removed GPS location");
  await expect(page.getByTestId("clean-result")).not.toContainText("Verifying the cleaned copy");
  // The watermark result is not a metadata declaration, so cleaning must not report it as removed.
  await expect(page.getByTestId("ai-disclosure")).toHaveCount(0);
});

test.describe("metadata cleaner", () => {
  test("creates a separate cleaned file and leaves the original untouched", async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    const original = plainPhoto();
    const originalHash = sha256(original);
    await page.goto("/cleaner/");
    await upload(page, "photo.jpg", "image/jpeg", original);
    await expect(page.getByTestId("run-clean")).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("run-clean").click()]);
    await expect(page.getByTestId("clean-actions")).toContainText("Removed GPS location");
    await expect(page.getByTestId("download-clean")).toBeVisible(); // download again
    const cleaned = new Uint8Array(readFileSync((await download.path())!));
    expect(download.suggestedFilename()).toBe("photo.synthoff-clean.jpg");
    expect(sha256(cleaned)).not.toBe(originalHash);
    expect(sha256(original)).toBe(originalHash);

    const blocks = await extractMetadataBlocks(cleaned, "jpeg");
    const s = summarizeExif(parseTiff(blocks.exif!.tiff));
    expect(s.gps).toBeUndefined();
    expect(s.artist).toBeUndefined();
    expect(s.make).toBe("Sony");
    expect(scanOf(cleaned)).toEqual(scanOf(original)); // image data copied unchanged
    expect(assertNoUploads(requests, baseURL!)).toEqual([]);
  });

  test("pixel disruption re-encodes to a slightly smaller PNG and says its effect is unverified", async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    const out = await runDisruption(page, "art.png", "image/png", rgbaPng(1000, 800));
    await expect(page.getByTestId("ns-result")).toContainText("unverified");
    expect(out.name).toMatch(/\.png$/);
    expect([out.bytes.readUInt32BE(16), out.bytes.readUInt32BE(20)]).toEqual([999, 799]); // IHDR: 0.1% smaller
    // The page describes the step without exposing its parameters.
    await expect(page.getByRole("main")).not.toContainText(/0\.1%|±1|5% of pixels|Resized from/);
    expect(assertNoUploads(requests, baseURL!)).toEqual([]);
  });

  test("pixel disruption keeps transparency in PNG and handles a large image", async ({ page }) => {
    const out = await runDisruption(page, "art.png", "image/png", rgbaPng(2000, 1500));
    expect(out.name).toMatch(/\.png$/);
    expect([out.bytes.readUInt32BE(16), out.bytes.readUInt32BE(20)]).toEqual([1998, 1498]);
    expect(out.bytes[25]).toBe(6); // IHDR colour type 6 = RGBA, alpha kept
    await expect(page.getByTestId("ns-result")).toContainText("pixels disrupted");
    // The label describes the result, not the current checkbox.
    await page.getByTestId("ns-disrupt").click();
    await expect(page.getByTestId("ns-result")).toContainText("pixels disrupted");
  });

  test("pixel disruption works on a 1×1 image", async ({ page }) => {
    const out = await runDisruption(page, "dot.png", "image/png", rgbaPng(1, 1));
    expect([out.bytes.readUInt32BE(16), out.bytes.readUInt32BE(20)]).toEqual([1, 1]);
  });

  test("pixel disruption can output JPEG", async ({ page }) => {
    const out = await runDisruption(page, "art.png", "image/png", rgbaPng(640, 480), /^JPEG/);
    expect(out.name).toMatch(/\.jpg$/);
    expect([...out.bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  });

  test("pixel disruption can output WebP where the browser can encode it", async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "Safari cannot encode WebP; covered by the error-path check");
    const out = await runDisruption(page, "art.png", "image/png", rgbaPng(640, 480), /^WebP/);
    expect(out.name).toMatch(/\.webp$/);
    expect(out.bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
  });

  test("a copy made by one tool is not shown as the other tool's result", async ({ page }) => {
    await page.goto("/");
    await upload(page, "photo.jpg", "image/jpeg", plainPhoto());
    await expect(page.getByTestId("ns-run")).toBeEnabled();
    await page.getByTestId("ns-run").click();
    await expect(page.getByTestId("ns-result")).toBeVisible();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /Metadata Cleaner/ }).click();
    await expect(page.getByTestId("run-clean")).toBeEnabled(); // the image carried over
    await expect(page.getByTestId("clean-result")).toHaveCount(0);
    await expect(page.getByTestId("session-card")).toContainText("photo.jpg");
  });

  test("Replace swaps the image in place", async ({ page }) => {
    await page.goto("/inspect/");
    await upload(page, "photo.jpg", "image/jpeg", plainPhoto());
    await expect(page.getByTestId("session-card")).toContainText("photo.jpg");
    await page.getByTestId("replace-input").setInputFiles(fileArg("art.png", "image/png", rgbaPng(64, 64)));
    await expect(page.getByTestId("session-card")).toContainText("art.png");
    await expect(page.getByTestId("session-card")).toContainText("64×64");
  });

  test("requires acknowledgement and preserves Content Credentials", async ({ page }) => {
    // A C2PA-signed JPEG with GPS EXIF added after signing.
    const bytes = buildRealJpeg(c2paFixture("C.jpg"), { keepJumbf: true, exif: buildExif({ gps: { lat: 10, lon: 10 } }) });
    await page.goto("/cleaner/");
    await upload(page, "signed.jpg", "image/jpeg", bytes);
    await expect(page.getByTestId("ack-c2pa")).toBeVisible();
    await expect(page.getByTestId("run-clean")).toBeDisabled();
    await page.getByText("More options", { exact: true }).click();
    await expect(page.getByRole("radio", { name: /PNG/ })).toBeDisabled();
    await page.getByTestId("ack-c2pa").click();
    await page.getByTestId("run-clean").click();
    await expect(page.getByTestId("clean-result")).toContainText("Content Credentials (C2PA manifest store)");
    await expect(page.getByTestId("clean-result")).toContainText("no longer match");
    await expect(page.getByTestId("clean-actions")).toContainText("Removed GPS location");
  });

  test("allows clean up of AI-declared files but warns about disclosure", async ({ page }) => {
    await page.goto("/cleaner/");
    await upload(page, "poster.jpg", "image/jpeg", aiDeclaredJpeg());
    await page.getByRole("radio", { name: "Custom" }).click();
    await expect(page.getByTestId("opt-gps")).toBeChecked(); // Custom starts from the current preset
    await page.getByTestId("opt-iptc").click();
    await page.getByTestId("run-clean").click();
    await expect(page.getByTestId("ai-disclosure")).toContainText("disclose");
  });

  test("clear session releases the image", async ({ page }) => {
    await page.goto("/inspect/");
    await upload(page, "photo.jpg", "image/jpeg", plainPhoto());
    await expect(page.getByTestId("assessment")).toBeVisible();
    await page.getByRole("button", { name: "Clear session" }).first().click();
    await expect(page.getByTestId("assessment")).toHaveCount(0);
    await expect(page.getByText("Drop an image here, or click to choose")).toBeVisible();
  });
});

test.describe("Synth Off", () => {
  test("is in the sidebar and makes a stripped, disrupted PNG by default", async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    await page.goto("/inspect/");
    const nav = page.getByRole("navigation", { name: "Main" }).getByRole("link");
    await expect(nav).toHaveText([/Synth Off/, /Metadata Cleaner/, /Inspect Image/, /Convert/]);
    await nav.first().click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Synth Off", exact: true })).toBeVisible();
    await upload(page, "photo.jpg", "image/jpeg", plainPhoto());
    await expect(page.getByTestId("ns-run")).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ns-run").click()]);
    await expect(page.getByTestId("ns-actions")).toContainText("pattern disruption");
    await expect(page.getByTestId("ns-result")).toContainText("pixels disrupted");
    expect(download.suggestedFilename()).toMatch(/\.png$/);
    const png = new Uint8Array(readFileSync((await download.path())!));
    const blocks = await extractMetadataBlocks(png, "png");
    expect(blocks.exif).toBeFalsy();
    expect(blocks.xmp ?? null).toBeFalsy();
    expect(assertNoUploads(requests, baseURL!)).toEqual([]);
  });

  test("disruption can be switched off and lossy output chosen", async ({ page }) => {
    await page.goto("/");
    await upload(page, "art.png", "image/png", rgbaPng(320, 240));
    await expect(page.getByTestId("ns-run")).toBeEnabled();
    await page.getByTestId("ns-disrupt").click();
    await page.getByRole("radio", { name: /^JPEG/ }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ns-run").click()]);
    await expect(page.getByTestId("ns-result")).toContainText("Metadata stripped");
    await expect(page.getByTestId("ns-result")).not.toContainText("pixels disrupted");
    await expect(page.getByTestId("ns-actions")).not.toContainText("pattern disruption");
    expect(download.suggestedFilename()).toMatch(/\.jpg$/);
  });

  test("strips Content Credentials", async ({ page }) => {
    await page.goto("/");
    await upload(page, "C.jpg", "image/jpeg", c2paFixture("C.jpg"));
    await expect(page.getByTestId("ns-c2pa-note")).toBeVisible();
    await expect(page.getByTestId("ns-run")).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ns-run").click()]);
    await expect(page.getByTestId("ns-actions")).toContainText("Removed Content Credentials");
    const png = new Uint8Array(readFileSync((await download.path())!));
    expect((await extractMetadataBlocks(png, "png")).jumbf).toHaveLength(0);
    await expect(page.getByTestId("ns-result")).not.toContainText("Inspecting");
  });
});

test("keeps working offline after the first visit", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    // Wait until precaching has finished.
    for (let i = 0; i < 50 && !reg.active; i += 1) await new Promise((r) => setTimeout(r, 100));
  });
  await page.reload();
  await page.goto("/inspect/");
  await context.setOffline(true);
  await upload(page, "photo.jpg", "image/jpeg", plainPhoto());
  await expect(page.getByTestId("assessment")).toBeVisible();
  await expect(page.getByTestId("module-exif")).toContainText("EXIF");
  await context.setOffline(false);
});

test.describe("SEO", () => {
  const pages = [
    { path: "/", title: /^SynthOff: Remove AI Image Metadata & Content Credentials Online$/, canonical: "/", og: "/og/synth-off.png", tool: "Synth Off" },
    { path: "/cleaner/", title: /^Remove Metadata from Photos.* \| SynthOff$/, canonical: "/cleaner/", og: "/og/cleaner.png", tool: "Metadata Cleaner" },
    { path: "/inspect/", title: /^AI Image Metadata Checker.* \| SynthOff$/, canonical: "/inspect/", og: "/og/inspect.png", tool: "Inspect Image" },
    { path: "/convert/", title: /^Convert JPG & PNG to WebP.* \| SynthOff$/, canonical: "/convert/", og: "/og/convert.png", tool: "Convert" },
  ];
  const ldBlocks = async (page: import("@playwright/test").Page) =>
    (await page.locator('script[type="application/ld+json"]').allTextContents()).flatMap((t) => {
      const json = JSON.parse(t);
      return (json["@graph"] ?? [json]) as Record<string, unknown>[];
    });

  for (const p of pages) {
    test(`${p.path}: title, description, canonical, share image, one h1, FAQ matching its schema`, async ({ page, request }) => {
      await page.goto(p.path);
      await expect(page).toHaveTitle(p.title);
      const meta = (sel: string, attr = "content") => page.locator(sel).first().getAttribute(attr);
      expect((await meta('meta[name="description"]'))!.length).toBeGreaterThan(80);
      const canonical = new URL((await meta('link[rel="canonical"]', "href"))!);
      expect(canonical.origin).toBe("https://synthoff.com");
      expect(canonical.pathname).toBe(p.canonical);
      expect(await meta('meta[property="og:image"]')).toBe(`https://synthoff.com${p.og}`);
      expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
      expect(await meta('meta[name="author"]')).toBe("Amirul Sizan");
      expect((await request.get(p.og)).headers()["content-type"]).toBe("image/png");
      await expect(page.locator("h1")).toHaveCount(1);

      const graph = await ldBlocks(page);
      expect(graph.map((n) => n["@type"])).toEqual(["WebSite", "Organization", "Person", "WebApplication", "BreadcrumbList", "FAQPage"]);
      const app = graph.find((n) => n["@type"] === "WebApplication")!;
      expect(app.url).toBe(`https://synthoff.com${p.canonical}`);
      expect(String(app.name)).toContain(p.tool);
      // Every FAQ answer in the schema is visible on the page.
      const faq = graph.find((n) => n["@type"] === "FAQPage")!.mainEntity as { name: string }[];
      await expect(page.locator("details h3")).toHaveCount(faq.length);
      for (const q of faq) await expect(page.locator("details h3", { hasText: q.name })).toHaveCount(1);
    });
  }

  test("site graph credits the author and publisher; the footer links them", async ({ page }) => {
    await page.goto("/convert/");
    const graph = await ldBlocks(page);
    expect(graph.find((n) => n["@type"] === "Person")).toMatchObject({ name: "Amirul Sizan", url: "https://amirulsizan.com/" });
    expect(graph.find((n) => n["@type"] === "Organization")).toMatchObject({ name: "Bongo Wiki", url: "https://bongowiki.com/" });
    const footer = page.getByTestId("site-footer");
    await expect(footer.getByTestId("footer-pages").getByRole("link")).toHaveText(["About", "Privacy policy"]);
    await expect(footer.getByTestId("footer-credits")).toHaveText("Dev by Amirul Sizan·Powered by Bongo Wiki");
    await expect(footer).not.toContainText("(");
    await expect(footer.getByRole("link", { name: "Amirul Sizan" })).toHaveAttribute("href", "https://amirulsizan.com/");
    await expect(footer.getByRole("link", { name: "Bongo Wiki" })).toHaveAttribute("href", "https://bongowiki.com/");
    // Pages on the left, credits on the right.
    const [pagesBox, creditsBox] = await Promise.all([footer.getByTestId("footer-pages").boundingBox(), footer.getByTestId("footer-credits").boundingBox()]);
    expect(pagesBox!.x + pagesBox!.width).toBeLessThan(creditsBox!.x);
    // Copyright: in the sidebar on desktop, not in the footer.
    await expect(page.getByTestId("sidebar-copyright")).toHaveText(/^© \d{4} SynthOff$/);
    await expect(page.getByTestId("sidebar-copyright")).toBeVisible();
    await expect(footer.getByText(/©/)).toBeHidden();
  });

  test("about page: metadata, one h1, AboutPage schema and links to every tool", async ({ page }) => {
    await page.goto("/about/");
    await expect(page).toHaveTitle("About SynthOff | SynthOff");
    await expect(page.locator("h1")).toHaveText("About SynthOff");
    expect(new URL((await page.locator('link[rel="canonical"]').getAttribute("href"))!).pathname).toBe("/about/");
    const graph = await ldBlocks(page);
    expect(graph.map((n) => n["@type"])).toEqual(["WebSite", "Organization", "Person", "AboutPage"]);
    expect(graph[3]).toMatchObject({ url: "https://synthoff.com/about/", author: { "@id": "https://synthoff.com/#author" } });
    const main = page.getByRole("main");
    for (const t of ["Synth Off", "Metadata Cleaner", "Inspect Image", "Convert"]) await expect(main.getByRole("link", { name: new RegExp(`^${t}`) })).toBeVisible();
    await expect(main).toContainText("Amirul Sizan");
    await expect(main).toContainText("Bongo Wiki");
    await expect(main).not.toContainText("\u2014"); // no em-dashes
  });

  test("ships robots.txt, a dated sitemap, a manifest, a privacy policy and a helpful 404", async ({ page, request }) => {
    expect(await (await request.get("/robots.txt")).text()).toMatch(/Sitemap: https:\/\/synthoff\.com\/sitemap\.xml/);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    for (const path of ["/", "/cleaner/", "/inspect/", "/convert/", "/about/", "/privacy/"]) expect(sitemap).toContain(`<loc>https://synthoff.com${path}</loc>`);
    expect(sitemap).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}T/);
    expect((await (await request.get("/manifest.webmanifest")).json()).short_name).toBe("SynthOff");

    await page.goto("/privacy/");
    await expect(page).toHaveTitle("Privacy Policy | SynthOff");
    await expect(page.locator("h1")).toHaveText("Privacy Policy");
    await expect(page.getByRole("main")).toContainText("No cookies, analytics or ads");

    const res = await page.goto("/does-not-exist/");
    expect(res!.status()).toBe(404);
    for (const content of await page.locator('meta[name="robots"]').evaluateAll((els) => els.map((e) => e.getAttribute("content"))))
      expect(content).toMatch(/noindex/);
    await expect(page.getByRole("main").getByRole("link")).toHaveCount(4);
  });
});

/* ------------------------------------------------------------------ Convert */

/** Width/height from a WebP header (VP8, VP8L or VP8X) and whether it is lossless. */
function webpInfo(b: Buffer) {
  expect(b.subarray(0, 4).toString("latin1")).toBe("RIFF");
  expect(b.subarray(8, 12).toString("latin1")).toBe("WEBP");
  const chunk = b.subarray(12, 16).toString("latin1");
  if (chunk === "VP8X") {
    const w = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
    const h = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
    return { w, h, lossless: b.includes(Buffer.from("VP8L")) };
  }
  if (chunk === "VP8L") {
    const bits = b.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1, lossless: true };
  }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, lossless: false };
}

/** Incompressible RGB noise, so "fit size" has real work to do. */
function noisePng(w: number, h: number): Uint8Array {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  const noise = randomBytes(w * 3 * h);
  for (let y = 0; y < h; y++) noise.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const td = Buffer.concat([Buffer.from(type, "latin1"), data]); const o = Buffer.alloc(td.length + 8); o.writeUInt32BE(data.length, 0); td.copy(o, 4); o.writeUInt32BE(crc(td), td.length + 4); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

function psdFile(w: number, h: number): Uint8Array {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([0, 128, 255, 255], i * 4);
  return writePsdUint8Array({ width: w, height: h, imageData: { data, width: w, height: h } }, { generateThumbnail: false });
}

/** A PDF-compatible Illustrator file: two 200×100 pt artboards. */
function aiFile(): Uint8Array {
  const doc = new jsPDF({ unit: "pt", format: [200, 100], orientation: "landscape" });
  doc.setFillColor(255, 90, 54);
  doc.rect(20, 20, 160, 60, "F");
  doc.addPage([200, 100], "landscape");
  doc.setFillColor(17, 17, 20);
  doc.circle(100, 50, 40, "F");
  return new Uint8Array(doc.output("arraybuffer"));
}

async function convert(page: import("@playwright/test").Page, files: { name: string; mime: string; bytes: Uint8Array }[], setup?: () => Promise<void>) {
  await page.goto("/convert/");
  await page.getByTestId("file-input").setInputFiles(files.map((f) => fileArg(f.name, f.mime, f.bytes)));
  await expect(page.getByTestId("convert-item")).toHaveCount(files.length);
  await setup?.();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("convert-run").click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync((await download.path())!) };
}

test.describe("Convert", () => {
  test("JPG → lossless WebP, entirely in the browser", async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    const out = await convert(page, [{ name: "photo.jpg", mime: "image/jpeg", bytes: plainPhoto() }]);
    expect(out.name).toBe("photo.webp");
    const info = webpInfo(out.bytes);
    expect(info.lossless).toBe(true);
    await expect(page.getByTestId("convert-item")).toHaveAttribute("data-status", "done");
    await expect(page.getByTestId("convert-result")).toContainText("1 file ready");
    expect(assertNoUploads(requests, baseURL!)).toEqual([]);
  });

  test("PNG → resized lossy WebP keeps the aspect ratio and alpha", async ({ page }) => {
    const out = await convert(page, [{ name: "art.png", mime: "image/png", bytes: rgbaPng(800, 400) }], async () => {
      await page.getByRole("radio", { name: "Resize" }).click();
      await page.getByRole("radio", { name: "25%" }).click();
    });
    expect(webpInfo(out.bytes)).toMatchObject({ w: 200, h: 100, lossless: false });
    expect(out.bytes.includes(Buffer.from("ALPH"))).toBe(true); // transparency kept
  });

  test("PNG → WebP fitted under a target file size", async ({ page }) => {
    const out = await convert(page, [{ name: "noise.png", mime: "image/png", bytes: noisePng(640, 480) }], async () => {
      await page.getByRole("radio", { name: "Fit size" }).click();
      await page.getByTestId("fit-target").fill("40");
    });
    expect(out.bytes.length).toBeLessThanOrEqual(40 * 1024);
    expect(webpInfo(out.bytes).lossless).toBe(false);
    await expect(page.getByTestId("convert-item")).toContainText("quality");
  });

  test("PSD → PNG from the flattened composite", async ({ page }) => {
    const out = await convert(page, [{ name: "design.psd", mime: "image/vnd.adobe.photoshop", bytes: psdFile(120, 80) }]);
    expect(out.name).toBe("design.png");
    expect([out.bytes.readUInt32BE(16), out.bytes.readUInt32BE(20)]).toEqual([120, 80]);
  });

  test("AI → one JPG per artboard at 2×, delivered as a ZIP", async ({ page }) => {
    const out = await convert(page, [{ name: "logo.ai", mime: "application/illustrator", bytes: aiFile() }], async () => {
      await page.getByRole("radio", { name: "JPG" }).click();
    });
    expect(out.name).toBe("synthoff-converted.zip");
    const files = unzipSync(new Uint8Array(out.bytes));
    expect(Object.keys(files)).toEqual(["logo-artboard-1.jpg", "logo-artboard-2.jpg"]);
    expect([...files["logo-artboard-1.jpg"].subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    await expect(page.getByTestId("convert-item")).toContainText("2 artboards");
  });

  test("a mixed batch converts each file to its own target and zips the result", async ({ page }) => {
    const out = await convert(page, [
      { name: "a.png", mime: "image/png", bytes: rgbaPng(64, 64) },
      { name: "b.psd", mime: "image/vnd.adobe.photoshop", bytes: psdFile(32, 32) },
      { name: "notes.txt", mime: "text/plain", bytes: new TextEncoder().encode("not an image at all") },
    ]);
    expect(out.name).toBe("synthoff-converted.zip");
    expect(Object.keys(unzipSync(new Uint8Array(out.bytes))).sort()).toEqual(["a.webp", "b.png"]);
    await expect(page.getByTestId("convert-error")).toContainText("Unsupported file");
    await expect(page.getByTestId("webp-settings")).toBeVisible();
    await expect(page.getByTestId("design-settings")).toBeVisible();
    await expect(page.getByTestId("convert-download")).toContainText("Download all (ZIP)");
  });
});

test("lossless WebP decodes to exactly the same pixels as the source PNG", async ({ page }) => {
  const src = noisePng(97, 61);
  const out = await convert(page, [{ name: "noise.png", mime: "image/png", bytes: src }]);
  const diff = await page.evaluate(async ([a, b]) => {
    const pixels = async (b64: string, type: string) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type }));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      return ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    };
    const [pa, pb] = await Promise.all([pixels(a, "image/png"), pixels(b, "image/webp")]);
    if (pa.length !== pb.length) return -1;
    let n = 0;
    for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) n++;
    return n;
  }, [Buffer.from(src).toString("base64"), out.bytes.toString("base64")]);
  expect(diff).toBe(0);
});
