import type { RunState } from "../engine/types";
import type { Media } from "./config";

/** What a run's scrubber record says is in the canister, or nothing until it says. */
export function recordedMedia(state: RunState): Media | undefined {
  const kind = state.steps["scrubber-record"]?.values.kind;
  if (kind?.kind !== "choice") return undefined;
  return kind.option === "sorb" ? "granular" : "cartridge";
}
