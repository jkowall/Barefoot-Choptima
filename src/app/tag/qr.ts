/**
 * The QR matrix for a Preflight tag. Encoding runs on the device with `qrcode-generator`; the
 * address is never sent anywhere. Error correction level M keeps the code readable through a
 * scuffed or wet label while staying small for a short address.
 */
import qrcode from "qrcode-generator";

/** The route a tag opens. It is a route name only: no id, no value. */
export const TAG_ROUTE = "preflight";

/** The address a printed tag holds: this app's own origin and path, with the Preflight route. */
export function tagAddress(location: Pick<Location, "origin" | "pathname">): string {
  return `${location.origin}${location.pathname}#/${TAG_ROUTE}`;
}

/** Rows of modules, dark is true. Square, with no quiet zone: the drawing adds it. */
export function qrMatrix(text: string): boolean[][] {
  const code = qrcode(0, "M");
  code.addData(text, "Byte");
  code.make();
  const size = code.getModuleCount();
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, col) => code.isDark(row, col)));
}

/**
 * The dark modules as one SVG path, a unit square per module, offset by the quiet zone. One path
 * keeps the drawing light and needs no style attribute, so the strict CSP is untouched.
 */
export function qrPath(matrix: readonly (readonly boolean[])[], quiet: number): string {
  const parts: string[] = [];
  matrix.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${String(x + quiet)} ${String(y + quiet)}h1v1h-1z`);
    });
  });
  return parts.join("");
}
