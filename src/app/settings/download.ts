import { Capacitor } from "@capacitor/core";

/** What became of a file handed off for saving. */
export type SaveOutcome = "handed-off" | "cancelled" | "failed";

/**
 * Hands a file, made from text on this device, to the platform for saving. Nothing is sent anywhere
 * by this app.
 *
 * In a browser, the file goes to the browser's download. In the native apps, whose web view cannot
 * save a download, the file is written to the app's cache and offered in the system share sheet,
 * where the diver chooses where it goes (Files, Drive, mail). Closing the sheet without choosing
 * reports "cancelled", so the caller does not record an export that did not happen.
 */
export async function saveText(text: string, fileName: string, type: string): Promise<SaveOutcome> {
  if (!Capacitor.isNativePlatform()) {
    downloadInBrowser(text, fileName, type);
    return "handed-off";
  }
  let uri: string;
  try {
    const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
    // Each export gets its own folder, so a second export never replaces a file the share sheet
    // may still be reading. The file keeps its name, which is what the recipient sees.
    const folder = `exports/${crypto.randomUUID()}`;
    ({ uri } = await Filesystem.writeFile({ path: `${folder}/${fileName}`, data: text, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true }));
  } catch {
    return "failed";
  }
  try {
    const { Share } = await import("@capacitor/share");
    await Share.share({ title: fileName, files: [uri] });
    return "handed-off";
  } catch (error) {
    // On both platforms the plugin rejects with "Share canceled" when the diver closes the sheet
    // without choosing. Any other error (the plugin missing, no share service) is a failure.
    return isCancellation(error) ? "cancelled" : "failed";
  }
}

function isCancellation(error: unknown): boolean {
  return error instanceof Error && /cancel/i.test(error.message);
}

function downloadInBrowser(text: string, fileName: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
