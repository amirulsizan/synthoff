import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { buildExif, buildRealJpeg, buildXmp } from "../fixtures/builders";
import { extractMetadataBlocks } from "@/lib/processing/extract";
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

async function upload(page: import("@playwright/test").Page, name: string, mime: string, bytes: Uint8Array) {
  await page.getByTestId("file-input").first().setInputFiles(fileArg(name, mime, bytes));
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
    expect(download.suggestedFilename()).toMatch(/^pixelproof-poster-.*\.pdf$/);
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
  await expect(page.getByRole("button", { name: /Compare in detail/ })).toBeEnabled();
  // The watermark result is not a metadata declaration, so cleaning must not report it as removed.
  await expect(page.getByTestId("clean-result")).not.toContainText("AI-related declarations are not present");
});

test.describe("metadata cleaner & comparison", () => {
  test("creates a separate cleaned file and leaves the original untouched", async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    const original = plainPhoto();
    const originalHash = sha256(original);
    await page.goto("/cleaner/");
    await upload(page, "photo.jpg", "image/jpeg", original);
    await expect(page.getByTestId("run-clean")).toBeEnabled();
    await page.getByTestId("run-clean").click();
    await expect(page.getByTestId("clean-actions")).toContainText("Removed GPS location");

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-clean").click()]);
    const cleaned = new Uint8Array(readFileSync((await download.path())!));
    expect(download.suggestedFilename()).toBe("photo.pixelproof-clean.jpg");
    expect(sha256(cleaned)).not.toBe(originalHash);
    expect(sha256(original)).toBe(originalHash);

    const blocks = await extractMetadataBlocks(cleaned, "jpeg");
    const s = summarizeExif(parseTiff(blocks.exif!.tiff));
    expect(s.gps).toBeUndefined();
    expect(s.artist).toBeUndefined();
    expect(s.make).toBe("Sony");

    // Compare: hash differs, decoded pixels identical (lossless rewrite)
    await page.getByRole("button", { name: /Compare in detail/ }).click();
    await expect(page.getByTestId("pixel-diff")).toContainText("Decoded pixels are identical");
    expect(assertNoUploads(requests, baseURL!)).toEqual([]);
  });

  test("requires acknowledgement and preserves Content Credentials", async ({ page }) => {
    // A C2PA-signed JPEG with GPS EXIF added after signing.
    const bytes = buildRealJpeg(c2paFixture("C.jpg"), { keepJumbf: true, exif: buildExif({ gps: { lat: 10, lon: 10 } }) });
    await page.goto("/cleaner/");
    await upload(page, "signed.jpg", "image/jpeg", bytes);
    await expect(page.getByText("This file carries Content Credentials (C2PA)")).toBeVisible();
    await expect(page.getByTestId("run-clean")).toBeDisabled();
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
    await page.getByTestId("opt-iptc").click();
    await page.getByTestId("run-clean").click();
    await expect(page.getByTestId("clean-result")).toContainText("AI-related declarations are not present in the cleaned copy");
    await expect(page.getByTestId("clean-result")).toContainText("disclose");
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
