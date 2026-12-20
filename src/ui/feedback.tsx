import type { ReactNode } from "react";
import { ActiveIcon, AlertIcon, CautionIcon, CheckIcon, InfoIcon, PendingIcon } from "./icons";

/**
 * Status vocabulary shared by every screen. Each tone has its own icon shape and border style as
 * well as its color, so a badge, flag, or callout reads the same in grayscale.
 *
 * pending   open circle, neutral, solid hairline
 * active    target, gold
 * confirmed check, green
 * caution   triangle, violet, dashed border
 * alert     octagon, red, heavy border
 * info      circle i, neutral
 */
export type StatusTone = "pending" | "active" | "confirmed" | "caution" | "alert" | "info" | "neutral";
export type MessageTone = "info" | "caution" | "alert";

const TONE_ICONS: Record<StatusTone, (() => ReactNode) | undefined> = {
  pending: () => <PendingIcon />,
  active: () => <ActiveIcon />,
  confirmed: () => <CheckIcon />,
  caution: () => <CautionIcon />,
  alert: () => <AlertIcon />,
  info: () => <InfoIcon />,
  neutral: undefined,
};

/** The word a screen reader hears before a message, since the icon is decorative. */
const TONE_WORDS: Record<MessageTone, string> = { info: "Information", caution: "Caution", alert: "Alert" };

export function toneIcon(tone: StatusTone): ReactNode {
  return TONE_ICONS[tone]?.() ?? null;
}

/** A short state label: always a word, with the tone's icon in front. */
export function StatusBadge({ tone, icon, children }: { readonly tone: StatusTone; readonly icon?: ReactNode; readonly children: ReactNode }) {
  return (
    <span className="bf-badge" data-tone={tone}>
      {icon ?? toneIcon(tone)}
      <span>{children}</span>
    </span>
  );
}

/** A one-line message beside a field or value, for example a range flag. */
export function InlineFlag({ tone, children, id }: { readonly tone: MessageTone; readonly children: ReactNode; readonly id?: string }) {
  return (
    <p className="bf-flag" data-tone={tone} id={id}>
      {toneIcon(tone)}
      <span>
        <span className="bf-sr-only">{TONE_WORDS[tone]}: </span>
        {children}
      </span>
    </p>
  );
}

/** A block message with a title, for a standing note, a caution, or an alert. */
export function Callout({ tone, title, children, actions }: { readonly tone: MessageTone; readonly title: string; readonly children?: ReactNode; readonly actions?: ReactNode }) {
  return (
    <aside className="bf-callout" data-tone={tone} role={tone === "alert" ? "alert" : "note"}>
      <span className="bf-callout__icon">{toneIcon(tone)}</span>
      <div className="bf-callout__body">
        <p className="bf-callout__title">
          <span className="bf-sr-only">{TONE_WORDS[tone]}: </span>
          {title}
        </p>
        {children && <div className="bf-callout__text">{children}</div>}
        {actions && <div className="bf-callout__actions">{actions}</div>}
      </div>
    </aside>
  );
}

/** What appears here, and which list records it, when nothing has been recorded yet. */
export function EmptyState({ icon, title, children, action }: { readonly icon?: ReactNode; readonly title: string; readonly children: ReactNode; readonly action?: ReactNode }) {
  return (
    <section className="bf-empty">
      {icon && <span className="bf-empty__icon">{icon}</span>}
      <h3 className="bf-empty__title">{title}</h3>
      <div className="bf-empty__text">{children}</div>
      {action && <div className="bf-empty__action">{action}</div>}
    </section>
  );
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
