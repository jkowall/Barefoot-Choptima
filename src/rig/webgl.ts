/**
 * The context the model is drawn in, or null where there is none. A canvas keeps the attributes of
 * the first request, so everything that asks for it asks here.
 */
export function webgl(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  return canvas.getContext("webgl2", { alpha: true, antialias: true });
}

let able = false;

/**
 * Whether this device and browser can draw the model well enough to show it unasked. It asks the
 * browser itself, not a list of names: one that has no WebGL 2, or says it would draw it far too
 * slowly, keeps the still picture. A no is asked again the next time, because a device can be short of
 * graphics for a moment. A yes holds.
 */
export function drawsModel(): boolean {
  if (able) return true;
  const context = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  // Browsers allow a page only a few of these at once, so this one is given back.
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  able = context !== null;
  return able;
}
