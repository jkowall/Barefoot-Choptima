#!/usr/bin/env node
// Derives every logo asset from one master image.
//
//   node scripts/derive-icons.mjs [master.png] [output-root]
//
// The master is the full badge on a plain, light background. It defaults to assets/logo.png, so
// running the script with no arguments rebuilds every derived file. Pass a new image to replace
// the logo. Paths below are relative to the output root, which defaults to the repository root;
// pass another directory to preview the results without touching the repository.
//
// The script removes the master's background (only the part connected to the image edge, so light
// areas inside the badge survive), trims to the artwork, and writes:
//
//   assets/logo.png                 the artwork on the master's own background, square
//                                   (left alone when it is the master)
//   assets/logo-transparent.png     the cutout
//   public/logo.webp                the cutout, for display inside the app
//   public/logo-32.png, logo-64.png the cutout, for favicons and the app header
//   public/logo-180.png             the cutout on the app background (Apple touch icon)
//   public/logo-192.png, logo-512.png  the cutout on the app background (manifest, purpose any)
//   public/logo-512-maskable.png    the cutout inside the maskable safe zone on the app background
//   documentation/public/logo.png   the cutout, for the documentation site's header
//   documentation/public/favicon.png  the cutout, for the documentation site's favicon
//
// It draws with a headless Chromium canvas through Playwright, which the project already uses for
// its browser tests, so it needs no image library and runs on any platform.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const APP_BACKGROUND = "#0c0b09";
const MASTER_SIZE = 1024;
// How far a pixel may differ from the background color, per channel, and still count as background.
const BACKGROUND_TOLERANCE = 14;
// Edge pixels up to this distance are blended, which removes the light fringe around the cutout.
const FRINGE_DISTANCE = 72;
// Share of the canvas the artwork fills. Maskable icons keep the art inside the central 80% circle.
const FILL = { tile: 0.9, maskable: 0.7, cutout: 0.96 };

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const masterPath = path.resolve(process.argv[2] ?? path.join(repositoryRoot, "assets/logo.png"));
if (!existsSync(masterPath)) {
  console.error(`No master image at ${masterPath}`);
  console.error("Usage: node scripts/derive-icons.mjs [master.png] [output-root]");
  process.exit(1);
}
const root = process.argv[3] ? path.resolve(process.argv[3]) : repositoryRoot;

const macChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath = process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? (existsSync(macChrome) ? macChrome : undefined);

const outputs = [
  { file: "assets/logo.png", size: MASTER_SIZE, kind: "artwork", type: "image/png" },
  { file: "assets/logo-transparent.png", size: MASTER_SIZE, kind: "cutout", type: "image/png" },
  { file: "public/logo.webp", size: 384, kind: "cutout", type: "image/webp" },
  { file: "public/logo-32.png", size: 32, kind: "cutout", type: "image/png" },
  { file: "public/logo-64.png", size: 64, kind: "cutout", type: "image/png" },
  { file: "public/logo-180.png", size: 180, kind: "tile", type: "image/png" },
  { file: "public/logo-192.png", size: 192, kind: "tile", type: "image/png" },
  { file: "public/logo-512.png", size: 512, kind: "tile", type: "image/png" },
  { file: "public/logo-512-maskable.png", size: 512, kind: "maskable", type: "image/png" },
  { file: "documentation/public/logo.png", size: 384, kind: "cutout", type: "image/png" },
  { file: "documentation/public/favicon.png", size: 64, kind: "cutout", type: "image/png" },
  // Rewriting the master from itself would soften it a little on every run.
].filter(({ file }) => path.join(root, file) !== masterPath);

const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const page = await browser.newPage();
  const source = `data:image/png;base64,${(await readFile(masterPath)).toString("base64")}`;

  const rendered = await page.evaluate(
    async ({ source, outputs, appBackground, tolerance, fringe, fill }) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const width = image.naturalWidth;
      const height = image.naturalHeight;

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, width, height);
      const data = pixels.data;

      // The background color is the average of the four corners.
      const corners = [0, width - 1, (height - 1) * width, height * width - 1];
      const background = [0, 1, 2].map((channel) =>
        Math.round(corners.reduce((sum, index) => sum + data[index * 4 + channel], 0) / corners.length));
      const distance = (index) =>
        Math.max(
          Math.abs(data[index * 4] - background[0]),
          Math.abs(data[index * 4 + 1] - background[1]),
          Math.abs(data[index * 4 + 2] - background[2]),
        );

      // Flood fill from the image edge: only background connected to the outside is removed.
      const outside = new Uint8Array(width * height);
      const stack = [];
      const visit = (index) => {
        if (!outside[index] && distance(index) <= tolerance) {
          outside[index] = 1;
          stack.push(index);
        }
      };
      for (let x = 0; x < width; x += 1) { visit(x); visit((height - 1) * width + x); }
      for (let y = 0; y < height; y += 1) { visit(y * width); visit(y * width + width - 1); }
      while (stack.length > 0) {
        const index = stack.pop();
        const x = index % width;
        if (x > 0) visit(index - 1);
        if (x < width - 1) visit(index + 1);
        if (index >= width) visit(index - width);
        if (index < width * (height - 1)) visit(index + width);
      }

      // Cut out the background, and blend the pixels on the boundary so no light fringe remains.
      const touchesOutside = (index) => {
        const x = index % width;
        return (x > 0 && outside[index - 1]) || (x < width - 1 && outside[index + 1])
          || (index >= width && outside[index - width]) || (index < width * (height - 1) && outside[index + width]);
      };
      const artwork = new ImageData(new Uint8ClampedArray(data), width, height);
      let left = width, top = height, right = -1, bottom = -1;
      for (let index = 0; index < width * height; index += 1) {
        const offset = index * 4;
        if (outside[index]) {
          data[offset + 3] = 0;
          continue;
        }
        if (touchesOutside(index)) {
          const alpha = Math.min(1, Math.max(0.05, (distance(index) - tolerance) / (fringe - tolerance)));
          for (let channel = 0; channel < 3; channel += 1) {
            data[offset + channel] = Math.round((data[offset + channel] - (1 - alpha) * background[channel]) / alpha);
          }
          data[offset + 3] = Math.round(alpha * 255);
        }
        const x = index % width;
        const y = (index - x) / width;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
      if (right < 0) throw new Error("The whole image matched the background color.");

      const toCanvas = (imageData) => {
        const layer = document.createElement("canvas");
        layer.width = width;
        layer.height = height;
        layer.getContext("2d").putImageData(imageData, 0, 0);
        return layer;
      };
      const cutoutLayer = toCanvas(pixels);
      const artworkLayer = toCanvas(artwork);
      const box = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
      const side = Math.max(box.w, box.h);

      // Halve repeatedly before the final draw. One large downscale step aliases fine engraving.
      const draw = (layer, size, share, backdrop, type) => {
        let current = document.createElement("canvas");
        current.width = side;
        current.height = side;
        current.getContext("2d").drawImage(layer, box.x, box.y, box.w, box.h, (side - box.w) / 2, (side - box.h) / 2, box.w, box.h);
        const target = Math.round(size * share);
        while (current.width / 2 >= target) {
          const half = document.createElement("canvas");
          half.width = Math.round(current.width / 2);
          half.height = Math.round(current.height / 2);
          const halfContext = half.getContext("2d");
          halfContext.imageSmoothingQuality = "high";
          halfContext.drawImage(current, 0, 0, half.width, half.height);
          current = half;
        }
        const out = document.createElement("canvas");
        out.width = size;
        out.height = size;
        const outContext = out.getContext("2d");
        if (backdrop) {
          outContext.fillStyle = backdrop;
          outContext.fillRect(0, 0, size, size);
        }
        outContext.imageSmoothingQuality = "high";
        const inset = (size - target) / 2;
        outContext.drawImage(current, inset, inset, target, target);
        return out.toDataURL(type, 0.9).split(",")[1];
      };

      const masterBackground = `rgb(${background.join(",")})`;
      return {
        background,
        box,
        files: outputs.map(({ file, size, kind, type }) => ({
          file,
          base64:
            kind === "artwork" ? draw(artworkLayer, size, fill.tile, masterBackground, type)
            : kind === "cutout" ? draw(cutoutLayer, size, fill.cutout, null, type)
            : draw(cutoutLayer, size, kind === "maskable" ? fill.maskable : fill.tile, appBackground, type),
        })),
      };
    },
    { source, outputs, appBackground: APP_BACKGROUND, tolerance: BACKGROUND_TOLERANCE, fringe: FRINGE_DISTANCE, fill: FILL },
  );

  for (const { file, base64 } of rendered.files) {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, Buffer.from(base64, "base64"));
    console.log(`wrote ${file}`);
  }
  console.log(`background rgb(${rendered.background.join(", ")}), artwork box ${rendered.box.w} x ${rendered.box.h}`);
} finally {
  await browser.close();
}
