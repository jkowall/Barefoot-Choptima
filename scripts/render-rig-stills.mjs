#!/usr/bin/env node
// Renders the still pictures of the unit that lead the app's screens (src/ui/Stage.tsx).
//
//   node scripts/render-rig-stills.mjs [output-directory] [picture ...]
//
// The stills are drawn by the explorer's own scene (src/rig/scene.ts), so they always show the same
// model as the 3D view. Run it again after any change to the model, and look at every picture before
// committing it. Output defaults to src/rig/stills. Name pictures ("gen2-cells") or a
// generation ("gen2") to draw only those.
//
// Pictures have a transparent background and are cropped to the artwork. Each is written as WebP.
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(process.argv[2] ?? path.join(repositoryRoot, "src/rig/stills"));
const only = new Set(process.argv.slice(3));

// The canvas is square; the longest side of each cropped picture is scaled down to `size`.
const CANVAS = 1400;
const SIZE = { unit: 1000, part: 720, piece: 400 };
const QUALITY = 0.78;

const layers = { unit: true, tanks: false, bcd: false, diver: false };
const part = (id, more = {}) => ({ selected: { part: id }, isolated: true, ...more });
// The instruments sit at the end of a long cable. Their pictures keep the top of the artwork, and the
// stage stands them on its lower edge, where the cable runs out of sight.
const INSTRUMENT_CROP = { gen1: 0.42, gen2: 0.42 };
/** What the runner shows for a step, held at one moment of its motion when it has one. */
const moment = (step, media, at) => ({ step, media, at });
/** One entry per picture, the same for both generations. Keys are the picture names. */
const VIEWS = {
  ...Object.fromEntries(["black", "red", "blue", "olive", "pink", "white"].map((bag) => [`unit-${bag}`, { bag }])),
  exploded: { spread: 1 },
  cells: part("cells"), power: part("power", { spread: 1 }), hud: part("hud", { crop: INSTRUMENT_CROP }), scrubber: part("scrubber"), head: part("head"),
  lid: part("lid"), counterlungs: part("counterlungs", { seeThrough: true }), loopHoses: part("loopHoses"), dsv: part("dsv"),
  electronics: part("electronics", { seeThrough: true }), gasLines: part("gasLines"), oxygen: part("oxygen"), regulator: part("regulator"),
  controller: part("controller", { crop: { gen1: 0.29, gen2: 0.42 } }),
  // One of the four cells: the first in the picture of them all.
  cell: part("cells", { firstQuarter: true }),
  // What the runner shows for a step that covers several parts.
  valves: moment("adv-and-mavs", "cartridge"), "cylinder-gauge": moment("oxygen-on", "cartridge"), loop: moment("soak-loop-parts", "cartridge"),
  "loop-parts": moment("inspect-loop-parts", "cartridge", 100),
  controls: moment("handsets-and-hud", "cartridge"), canister: moment("oxygen-flush", "cartridge"),
  "canister-empty": moment("inspect-canister", "cartridge", 100),
  "canister-eac": moment("scrubber-installed", "cartridge", 100), "canister-sorb": moment("scrubber-installed", "granular", 100),
  // A step with a motion illustration of its own shows one moment of it: `at` percent of the way through.
  "load-eac": moment("load-scrubber", "cartridge", 36),
  "load-sorb": moment("load-scrubber", "granular"),
  "bore-plug-eac": moment("bore-plug", "cartridge", 0),
  "bore-plug-sorb": moment("bore-plug", "granular", 0),
  "install-head": moment("install-head", "cartridge", 25),
  "install-lid-eac": moment("install-lid", "cartridge", 25),
  "install-lid-sorb": moment("install-lid", "granular", 25),
};
/**
 * Every picture to draw. See-through parts take the theme's own neutral, light on the dark stage and
 * dark on the pale one, so a picture with them comes in two. Every other picture is the same in both.
 */
const PICTURES = ["gen1", "gen2"].flatMap((generation) => Object.entries(VIEWS).flatMap(([view, options]) => {
  const name = `${generation}-${view}`;
  const one = { generation, name, view: options, theme: "light-hc", file: name };
  return options.seeThrough ? [{ ...one, theme: "dark" }, { ...one, file: `${name}-sunlight` }] : [one];
}));

const macChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath = process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? (existsSync(macChrome) ? macChrome : undefined);

const server = await createServer({ root: repositoryRoot, logLevel: "error", server: { port: 0, host: "127.0.0.1" } });
await server.listen();
const { port } = server.httpServer.address();
const origin = `http://127.0.0.1:${String(port)}`;
const browser = await chromium.launch({ executablePath, args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: CANVAS, height: CANVAS }, reducedMotion: "reduce" });
  page.on("pageerror", (error) => { console.error(error); });
  await page.route(`${origin}/__stills`, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.goto(`${origin}/__stills`);
  for (const { generation, name, view, theme, file } of PICTURES) {
    if (only.size > 0 && !only.has(name) && !only.has(generation)) continue;
    const data = await page.evaluate(async ({ generation, view, theme, layers, canvasSize, longest, quality }) => {
      await import("/node_modules/barefoot-design/dist/tokens.css");
      await import("/src/styles/tokens.css");
      document.documentElement.dataset.theme = theme;
      const [{ createScene }, { defaultUnit, initialRig }] = await Promise.all([import("/src/rig/scene.ts"), import("/src/rig/config.ts")]);
      const { runnerView } = await import("/src/rig/stepView.ts");
      const canvas = document.createElement("canvas");
      canvas.style.cssText = `display:block;width:${canvasSize}px;height:${canvasSize}px`;
      document.body.replaceChildren(canvas);
      // The scene asks for the same context and gets this one, which keeps its pixels to read back.
      canvas.getContext("webgl2", { alpha: true, antialias: true, preserveDrawingBuffer: true });
      const unit = { ...defaultUnit, bagColor: view.bag ?? defaultUnit.bagColor };
      const scene = await createScene(canvas, () => true, generation, view.media ?? "cartridge", unit, initialRig.mount, () => {}, () => {}, () => {});
      scene.update(view.step ? runnerView(generation, view.step, initialRig, view.media) : { rig: initialRig, layers, isolated: false, spread: 0, tray: [], ...view });
      if (view.at !== undefined) scene.play(view.at);
      await new Promise((resolve) => setTimeout(resolve, 400));
      const copy = new OffscreenCanvas(canvas.width, canvas.height);
      const pen = copy.getContext("2d");
      pen.drawImage(canvas, 0, 0);
      const { data: pixels } = pen.getImageData(0, 0, copy.width, copy.height);
      // The bounds of the artwork above row `limit` and left of column `edge`.
      const boundsAbove = (limit, edge = copy.width) => {
        let [left, top, right, bottom] = [edge, limit, 0, 0];
        for (let y = 0; y < limit; y += 1) {
          for (let x = 0; x < edge; x += 1) {
            if (pixels[(y * copy.width + x) * 4 + 3] < 8) continue;
            left = Math.min(left, x); right = Math.max(right, x);
            top = Math.min(top, y); bottom = Math.max(bottom, y);
          }
        }
        return [left, top, right, bottom];
      };
      let [left, top, right, bottom] = boundsAbove(copy.height);
      if (view.crop) [left, top, right, bottom] = boundsAbove(top + Math.round((bottom - top) * view.crop[generation]));
      if (view.firstQuarter) [left, top, right, bottom] = boundsAbove(Math.round((top + bottom) / 2), Math.round((left + right) / 2));
      scene.dispose();
      const [width, height] = [right - left + 1, bottom - top + 1];
      const scale = Math.min(1, longest / Math.max(width, height));
      const crop = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
      const cropPen = crop.getContext("2d");
      cropPen.imageSmoothingQuality = "high";
      cropPen.drawImage(copy, left, top, width, height, 0, 0, crop.width, crop.height);
      // Artwork that runs past the canvas fades out at that edge, so it does not end in a hard cut.
      if (view.step) {
        cropPen.globalCompositeOperation = "destination-in";
        const cut = [[left <= 0, 0, 0, 1, 0], [top <= 0, 0, 0, 0, 1], [right >= copy.width - 1, crop.width, 0, -1, 0], [bottom >= copy.height - 1, 0, crop.height, 0, -1]];
        for (const [runsOn, x, y, across, down] of cut) {
          if (!runsOn) continue;
          const depth = 0.12 * Math.min(crop.width, crop.height);
          const fade = cropPen.createLinearGradient(x, y, x + across * depth, y + down * depth);
          fade.addColorStop(0, "transparent");
          fade.addColorStop(1, "black");
          cropPen.fillStyle = fade;
          cropPen.fillRect(0, 0, crop.width, crop.height);
        }
      }
      const bytes = new Uint8Array(await (await crop.convertToBlob({ type: "image/webp", quality })).arrayBuffer());
      return { width: crop.width, height: crop.height, bytes: Array.from(bytes) };
    }, { generation, view, theme, layers, canvasSize: CANVAS, longest: view.firstQuarter ? SIZE.piece : view.selected || view.step ? SIZE.part : SIZE.unit, quality: QUALITY });
    await writeFile(path.join(output, `${file}.webp`), Uint8Array.from(data.bytes));
    console.log(`${file}.webp ${String(data.width)}x${String(data.height)} ${String(Math.round(data.bytes.length / 1024))} KB`);
  }
} finally {
  await browser.close();
  await server.close();
}
