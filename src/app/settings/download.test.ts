import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(),
  writeFile: vi.fn(),
  share: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: mocks.isNativePlatform } }));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  Filesystem: { writeFile: mocks.writeFile },
}));
vi.mock("@capacitor/share", () => ({ Share: { share: mocks.share } }));

import { saveText } from "./download";

describe("saving an export", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("downloads in a browser and touches no native plugin", async () => {
    mocks.isNativePlatform.mockReturnValue(false);
    const createObjectURL = vi.fn(() => "blob:test");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.fn();
    const link = { click, remove: vi.fn() } as unknown as HTMLAnchorElement;
    vi.stubGlobal("document", { createElement: () => link, body: { append: vi.fn() } });

    await expect(saveText("{}", "a.json", "application/json")).resolves.toBe("handed-off");
    expect(link.download).toBe("a.json");
    expect(click).toHaveBeenCalledOnce();
    expect(mocks.writeFile).not.toHaveBeenCalled();
    expect(mocks.share).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("writes the text unchanged to the cache and opens the share sheet in a native app", async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.writeFile.mockResolvedValue({ uri: "file:///cache/a.json" });
    mocks.share.mockResolvedValue({});

    await expect(saveText("{\"v\":1.05}", "a.json", "application/json")).resolves.toBe("handed-off");
    expect(mocks.writeFile).toHaveBeenCalledWith({
      path: expect.stringMatching(/^exports\/[0-9a-f-]{36}\/a\.json$/),
      data: "{\"v\":1.05}",
      directory: "CACHE",
      encoding: "utf8",
      recursive: true,
    });
    expect(mocks.share).toHaveBeenCalledWith({ title: "a.json", files: ["file:///cache/a.json"] });
  });

  it("writes overlapping exports of the same file to different places", async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.writeFile.mockImplementation(({ path }: { path: string }) => Promise.resolve({ uri: `file:///cache/${path}` }));
    mocks.share.mockResolvedValue({});

    await Promise.all([saveText("1", "a.json", "application/json"), saveText("2", "a.json", "application/json")]);
    const paths = mocks.writeFile.mock.calls.map((call) => (call[0] as { path: string }).path);
    expect(new Set(paths).size).toBe(2);
    expect(paths.every((path: string) => path.endsWith("/a.json"))).toBe(true);
  });

  it("reports a closed share sheet as cancelled, not as an export", async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.writeFile.mockResolvedValue({ uri: "file:///cache/a.json" });
    mocks.share.mockRejectedValue(new Error("Share canceled"));

    await expect(saveText("{}", "a.json", "application/json")).resolves.toBe("cancelled");
  });

  it("reports any other share error as failed, not as a cancellation", async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.writeFile.mockResolvedValue({ uri: "file:///cache/a.json" });
    mocks.share.mockRejectedValue(new Error("Share API not available in this browser"));

    await expect(saveText("{}", "a.json", "application/json")).resolves.toBe("failed");
  });

  it("reports a failed write without opening the share sheet", async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.writeFile.mockRejectedValue(new Error("disk full"));

    await expect(saveText("{}", "a.json", "application/json")).resolves.toBe("failed");
    expect(mocks.share).not.toHaveBeenCalled();
  });
});
