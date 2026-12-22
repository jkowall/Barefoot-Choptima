/**
 * The context the model is drawn in, or null where there is none. A canvas keeps the attributes of
 * the first request, so everything that asks for it asks here.
 */
export function webgl(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  return canvas.getContext("webgl2", { alpha: true, antialias: true });
}
