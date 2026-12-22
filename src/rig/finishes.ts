import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type LatheGeometry } from "three";

// Let the texture filter average fine relief when zooming out to a whole rig.
function tile(bytes: Uint8Array<ArrayBuffer>, n: number) {
  const map = new DataTexture(bytes, n, n);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function noiseSource() {
  let seed = 197;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 24;
  };
}

// A lathe's default UVs give a 2 mm rolled edge the same space as an
// entire cylinder wall. Measure the profile so the machining stays fine.
export function turnedUV(g: LatheGeometry, pitch: number) {
  const { points } = g.parameters;
  const arc = [0], uv = g.attributes.uv;
  const loops = Math.max(1, Math.round(2 * Math.PI * Math.max(...points.map(p => p.x)) / pitch));
  for (let i = 1; i < points.length; i++) arc.push(arc[i - 1] + points[i].distanceTo(points[i - 1]) / pitch);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * loops, arc[i % points.length]);
}

// A 48 mm tile. The knit changes direction on alternate rows, while the
// webbing has longitudinal ribs. Broad variation survives the mip levels
// where individual threads disappear in a full-body view.
export function textile(webbing: boolean) {
  const n = 128;
  const color = new Uint8Array(n * n * 4), normal = new Uint8Array(n * n * 4);
  const noise = noiseSource();
  const height = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const u = x * Math.PI / 4, v = y * Math.PI / 4;
      const rib = webbing ? Math.cos(u) + .35 * Math.cos(2 * v + Math.sin(u))
        : Math.cos(2 * u + Math.cos(v)) * .6 + Math.sin(v) * Math.cos(u);
      const strand = noise() / 255;
      const shade = (webbing ? 192 : 206) + 22 * rib + 21 * strand + 7 * Math.cos(u * .25 + v * .125);
      color.set([shade, shade, shade, 255], 4 * i);
      height[i] = rib + .6 * strand;
    }
  }
  const at = (x: number, y: number) => height[((y + n) % n) * n + (x + n) % n];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      normal.set([128 + 31 * (at(x - 1, y) - at(x + 1, y)),
        128 + 31 * (at(x, y - 1) - at(x, y + 1)), 240, 255], 4 * (y * n + x));
    }
  }
  return { map: tile(color, n), normalMap: tile(normal, n) };
}

// Two-over, two-under twill. Offset each row by one bundle so the carbon
// weave catches the light along the diagonal under the blue resin.
export function carbonTwill() {
  const n = 64;
  const pixels = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const warp = ((x >> 4) + (y >> 4)) % 4 < 2;
      const u = ((warp ? x : y) % 16 + .5) / 16;
      const strand = Math.sin(u * Math.PI) * (1 + .08 * Math.cos(u * Math.PI * 12));
      const value = 84 + (warp ? 152 : 68) * strand;
      pixels.set([value, value, value, 255], (y * n + x) * 4);
    }
  }
  return tile(pixels, n);
}

// Red holds relief, green controls roughness. Overlapping fine machining lines
// follow the circumference of a turned wall. Steel keeps a diffuse grain.
export function grain(brushed: boolean) {
  const n = 256;
  const pixels = new Uint8Array(n * n * 4);
  const noise = noiseSource();
  for (let row = 0; row < n; row++) {
    const line = noise(), phase = noise() / 256 * 2 * Math.PI;
    const band = Math.cos(2 * Math.PI * row * 9 / n);
    for (let x = 0; x < n; x++) {
      const base = (row * n + x) * 4;
      const streak = .47 * line + 34 + 24 * Math.sin(2 * Math.PI * x * 3 / n + phase);
      pixels[base] = brushed ? streak + .29 * noise() : noise();
      pixels[base + 1] = brushed ? 122 + .52 * streak + .13 * noise() - 7 * band : 142 + noise() * .44;
      pixels[base + 3] = 255;
    }
  }
  const map = tile(pixels, n);
  map.repeat.set(2, 3);
  return map;
}

// Fine stipple and faint crossed impressions on molded rubber. A small tile
// follows the length of the hose, including while its couplings are moving.
export function hoseGrain() {
  const n = 64;
  const pixels = new Uint8Array(n * n * 4);
  const noise = noiseSource();
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const weave = Math.cos((x - y) * Math.PI / 4) * Math.sin((x + y) * Math.PI / 4);
      const relief = 46 + noise() * .62 + 38 * weave;
      pixels.set([relief, 246 - .40 * relief, 0, 255], (y * n + x) * 4);
    }
  }
  return tile(pixels, n);
}

// Generated in physical coordinates. One tile covers 48 mm of the black shell.
// Offset rows of rounded armor dots leave a fine woven ground in the gaps.
export function armorMaps() {
  const n = 256, pitch = 16;
  const color = new Uint8Array(n * n * 4);
  const normal = new Uint8Array(n * n * 4);
  const height = new Float32Array(n * n);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const row = Math.floor(y / pitch);
      const col = x + row % 2 * pitch / 2;
      const u = (col % pitch + .5) / pitch - .5, v = (y % pitch + .5) / pitch - .5;
      const distance = Math.hypot(u, v);
      const dot = clamp((.48 - distance) * 9);
      const fleck = Math.sin((row * 17 + Math.floor(col / pitch) % 16) * 121.31);
      const warp = Math.cos((x + y) * Math.PI / 2);
      const shade = 80 + 14 * warp + dot * (135 + fleck * 28);
      color.set([shade, shade, shade, 255], 4 * i);
      height[i] = dot * (1 - distance * .4) + warp * .06;
    }
  }
  const at = (x: number, y: number) => height[((y + n) % n) * n + (x + n) % n];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      normal.set([128 + 102 * (at(x - 1, y) - at(x + 1, y)),
        128 + 102 * (at(x, y - 1) - at(x, y + 1)), 234, 255], 4 * (y * n + x));
    }
  }
  return { map: tile(color, n), normalMap: tile(normal, n) };
}

// End grain of the wound sheet. Follow one continuous spiral, spacing the
// breaks by arc length so the corrugations stay small at the outer edge.
export function winding() {
  const n = 256, pixels = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x + .5 - n / 2, v = y + .5 - n / 2;
      const turns = Math.hypot(u, v) / 4.8;
      const row = turns - Math.atan2(v, u) / (2 * Math.PI);
      const across = row - Math.round(row);
      const along = Math.PI * (turns - across) ** 2 / 1.45;
      const groove = Math.max(0, 1 - Math.abs(across) * 3);
      const dash = Math.min(1, Math.max(0, (Math.abs(along - Math.round(along)) - .09) * 8));
      const shade = 248 - groove * (45 + 182 * dash);
      pixels.set([shade, shade, shade, 255], 4 * (y * n + x));
    }
  }
  return tile(pixels, n);
}

export function wrapper() {
  const n = 32, pixels = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const shade = 232 + 21 * Math.cos(i * Math.PI / 4);
    pixels.set([shade, shade, shade, 255], 4 * i);
  }
  return tile(pixels, n);
}
