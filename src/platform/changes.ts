/**
 * Tells the app's other open tabs that this tab wrote something, so each reads its data again and
 * no tab shows a run or a cell another tab has changed. The message carries no record contents,
 * only that something changed. Where the browser has no BroadcastChannel this does nothing: each
 * tab still reads everything when it opens.
 */
const CHANNEL_NAME = "barefoot-choptima-changes";
const MESSAGE = "changed";

let channel: BroadcastChannel | undefined;

function open(): BroadcastChannel | undefined {
  if (channel !== undefined) return channel;
  if (typeof BroadcastChannel === "undefined") return undefined;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return undefined;
  }
  return channel;
}

/** Calls `onChange` whenever another tab of the app says it wrote something. Returns the unsubscribe. */
export function listenForChanges(onChange: () => void): () => void {
  const current = open();
  if (current === undefined) return () => undefined;
  const handler = (event: MessageEvent<unknown>) => {
    if (event.data === MESSAGE) onChange();
  };
  current.addEventListener("message", handler);
  return () => current.removeEventListener("message", handler);
}

const writeListeners = new Set<() => void>();

/** Calls `onWrite` whenever this tab wrote something itself, so that sync can send it. Returns the unsubscribe. */
export function listenForOwnWrites(onWrite: () => void): () => void {
  writeListeners.add(onWrite);
  return () => { writeListeners.delete(onWrite); };
}

/** Says, to every other open tab of the app and to sync, that this tab wrote something. Never says what. */
export function announceChange(): void {
  for (const listener of writeListeners) listener();
  tellOtherTabs();
}

/** Says to the other tabs alone that what is stored changed: what sync brought is not this tab's to send. */
export function tellOtherTabs(): void {
  try {
    open()?.postMessage(MESSAGE);
  } catch {
    // A closed channel or a browser without one: the other tabs read everything when they open.
  }
}
