import { InfoIcon, type MessageTone } from "barefoot-design";
import type { MessageSeverity } from "../engine/cells/messages";

/**
 * The one mapping from a cell message's severity (src/engine/cells/messages.ts) to the tone it is
 * shown in. Screens use this and never choose a color for a cell message. A message tone has no
 * confirmed member, so no severity can reach green.
 */
const SEVERITY_TONES: Readonly<Record<MessageSeverity, MessageTone>> = { alert: "alert", caution: "caution", note: "info" };

export function severityTone(severity: MessageSeverity): MessageTone {
  return SEVERITY_TONES[severity];
}

export const UNOFFICIAL_NOTICE =
  "Unofficial. Not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist is authoritative.";

/**
 * The unofficial notice (AGENTS.md). "banner" for first run and Settings, "compact" for footers
 * and printed records. The wording is fixed here so every screen says the same thing.
 */
export function UnofficialNotice({ variant = "banner" }: { readonly variant?: "banner" | "compact" }) {
  return (
    <p className={`bf-notice bf-notice--${variant}`} role="note">
      <InfoIcon />
      <span>
        <strong>Unofficial.</strong> Not affiliated with or endorsed by Dive Rite. The manufacturer&rsquo;s current checklist is authoritative.
      </span>
    </p>
  );
}
