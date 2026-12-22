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
//   ios/.../AppIcon-512@2x.png      the cutout on the app background, 1024 square with no alpha
//                                   channel (App Store Connect refuses an icon that has one)
//   ios/.../Splash.imageset/*.png   the launch image: the cutout, small, on the app background
//   android/.../mipmap-*/ic_launcher_foreground.png  the adaptive icon's foreground: the cutout
//                                   inside the 66 dp safe circle of the 108 dp layer
//   android/.../mipmap-*/ic_launcher.png, ic_launcher_round.png  the cutout on the app background,
//                                   square and round, for launchers that ignore adaptive icons
//
// The adaptive icon's background and the Android launch screen take the app background as a color,
// in android/app/src/main/res/values/ic_launcher_background.xml and values/styles.xml.
//
// It draws with a headless Chromium canvas through Playwright, which the project already uses for
// its browser tests, so it needs no image library and runs on any platform.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { chromium } from "@playwright/test";

const APP_BACKGROUND = "#131615";
const MASTER_SIZE = 1024;
// How far a pixel may differ from the background color, per channel, and still count as background.
const BACKGROUND_TOLERANCE = 14;
// Edge pixels up to this distance are blended, which removes the light fringe around the cutout.
const FRINGE_DISTANCE = 72;
// Share of the canvas the artwork fills. Maskable icons keep the art inside the central 80% circle.
// The launch image shows the badge small in the middle of a square that the screen crops to fit.
const FILL = { tile: 0.9, maskable: 0.7, cutout: 0.96, splash: 0.22 };
// Outputs that a launcher masks with a circle are sized by the artwork's farthest opaque pixel from
// its center, not by its bounding box, so nothing of the badge (the ribbon ends) leaves the circle.
// The values are the circle's diameter as a share of the canvas: Android's adaptive foreground keeps
// the art inside the 66 dp safe circle of its 108 dp layer, and the legacy round icon keeps a margin.
const CIRCLE = { foreground: 66 / 108, round: 0.92 };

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

const IOS_ASSETS = "ios/App/App/Assets.xcassets";
const ANDROID_RES = "android/app/src/main/res";
const ANDROID_DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

// Canvas PNGs always carry an alpha channel. An opaque output is written from its raw pixels as an
// 8-bit RGB PNG instead.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
};
const encodeRgbPng = (rgba, size) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // color type: RGB, no alpha
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 3 + 1);
    for (let x = 0; x < size; x += 1) {
      const from = (y * size + x) * 4;
      rows.set(rgba.subarray(from, from + 3), row + 1 + x * 3);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};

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
  { file: `${IOS_ASSETS}/AppIcon.appiconset/AppIcon-512@2x.png`, size: 1024, kind: "tile", type: "image/png", opaque: true },
  ...["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"].map((name) => (
    { file: `${IOS_ASSETS}/Splash.imageset/${name}`, size: 2732, kind: "splash", type: "image/png" })),
  ...Object.entries(ANDROID_DENSITIES).flatMap(([density, scale]) => [
    { file: `${ANDROID_RES}/mipmap-${density}/ic_launcher_foreground.png`, size: 108 * scale, kind: "foreground", type: "image/png" },
    { file: `${ANDROID_RES}/mipmap-${density}/ic_launcher.png`, size: 48 * scale, kind: "tile", type: "image/png" },
    { file: `${ANDROID_RES}/mipmap-${density}/ic_launcher_round.png`, size: 48 * scale, kind: "round", type: "image/png" },
  ]),
  // Rewriting the master from itself would soften it a little on every run.
].filter(({ file }) => path.join(root, file) !== masterPath);

const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const page = await browser.newPage();
  const source = `data:image/png;base64,${(await readFile(masterPath)).toString("base64")}`;

  const rendered = await page.evaluate(
    async ({ source, outputs, appBackground, tolerance, fringe, fill, circle }) => {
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
      // Farthest substantially opaque pixel from the center of the artwork's box.
      const centerX = box.x + box.w / 2;
      const centerY = box.y + box.h / 2;
      let reach = 0;
      for (let index = 0; index < width * height; index += 1) {
        if (data[index * 4 + 3] < 128) continue;
        const x = index % width;
        const y = (index - x) / width;
        reach = Math.max(reach, Math.hypot(x + 0.5 - centerX, y + 0.5 - centerY));
      }
      // The share of the canvas that puts the farthest pixel on a circle of the given diameter share.
      const inCircle = (diameter) => (diameter / 2) * side / reach;

      // Halve repeatedly before the final draw. One large downscale step aliases fine engraving.
      const draw = (layer, size, share, backdrop, type, { round = false, opaque = false } = {}) => {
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
          if (round) {
            outContext.beginPath();
            outContext.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
            outContext.fill();
            outContext.clip();
          } else {
            outContext.fillRect(0, 0, size, size);
          }
        }
        outContext.imageSmoothingQuality = "high";
        const inset = (size - target) / 2;
        outContext.drawImage(current, inset, inset, target, target);
        if (opaque) {
          // Raw RGBA, base64 encoded; the caller writes it without the alpha channel.
          const raw = outContext.getImageData(0, 0, size, size).data;
          let binary = "";
          for (let offset = 0; offset < raw.length; offset += 0x8000) {
            binary += String.fromCharCode(...raw.subarray(offset, offset + 0x8000));
          }
          return btoa(binary);
        }
        return out.toDataURL(type, 0.9).split(",")[1];
      };

      const masterBackground = `rgb(${background.join(",")})`;
      return {
        background,
        box,
        files: outputs.map(({ file, size, kind, type, opaque = false }) => ({
          file,
          size,
          opaque,
          base64:
            kind === "artwork" ? draw(artworkLayer, size, fill.tile, masterBackground, type)
            : kind === "cutout" ? draw(cutoutLayer, size, fill.cutout, null, type)
            : kind === "foreground" ? draw(cutoutLayer, size, inCircle(circle.foreground), null, type)
            : kind === "splash" ? draw(cutoutLayer, size, fill.splash, appBackground, type)
            : kind === "round" ? draw(cutoutLayer, size, inCircle(circle.round), appBackground, type, { round: true })
            : draw(cutoutLayer, size, kind === "maskable" ? fill.maskable : fill.tile, appBackground, type, { opaque }),
        })),
      };
    },
    { source, outputs, appBackground: APP_BACKGROUND, tolerance: BACKGROUND_TOLERANCE, fringe: FRINGE_DISTANCE, fill: FILL, circle: CIRCLE },
  );

  for (const { file, size, opaque, base64 } of rendered.files) {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    const bytes = Buffer.from(base64, "base64");
    await writeFile(target, opaque ? encodeRgbPng(bytes, size) : bytes);
    console.log(`wrote ${file}`);
  }
  console.log(`background rgb(${rendered.background.join(", ")}), artwork box ${rendered.box.w} x ${rendered.box.h}`);
} finally {
  await browser.close();
}
