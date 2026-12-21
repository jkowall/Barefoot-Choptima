import { describe, expect, it } from "vitest";
import { qrMatrix, qrPath, tagAddress, TAG_ROUTE } from "./qr";

describe("Preflight tag", () => {
  it("holds the app's own address with the Preflight route and nothing else", () => {
    expect(tagAddress({ origin: "https://choptima.barefootdive.app", pathname: "/" })).toBe("https://choptima.barefootdive.app/#/preflight");
    expect(TAG_ROUTE).toBe("preflight");
  });

  it("encodes a square matrix with the three finder patterns", () => {
    const matrix = qrMatrix("https://choptima.barefootdive.app/#/preflight");
    const size = matrix.length;
    expect(size).toBeGreaterThanOrEqual(21);
    expect((size - 17) % 4).toBe(0);
    for (const row of matrix) expect(row).toHaveLength(size);
    // Each finder pattern's corner module is dark, and the ring inside it light.
    for (const [r, c] of [[0, 0], [0, size - 7], [size - 7, 0]] as const) {
      expect(matrix[r]?.[c]).toBe(true);
      expect(matrix[r + 1]?.[c + 1]).toBe(false);
      expect(matrix[r + 3]?.[c + 3]).toBe(true);
    }
  });

  it("draws one square per dark module, offset by the quiet zone", () => {
    const path = qrPath([[true, false], [false, true]], 4);
    expect(path).toBe("M4 4h1v1h-1zM5 5h1v1h-1z");
  });
});
