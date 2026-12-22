import { type CSSProperties, type ReactNode, useId, useState } from "react";
import { StatusBadge, type StatusTone } from "./feedback";
import { AddedFieldMark, type FieldMarkView } from "./fields";
import { ActiveIcon, CheckIcon, ChevronRightIcon, ExternalIcon, HourglassIcon, InfoIcon, PendingIcon, RedoIcon, SkipIcon, TagIcon } from "./icons";

/**
 * How a step looks. Pending and active come from the run's position; completed and skipped from
 * the engine's StepStatus; stale from engine.md 5.10 (an answer it depended on changed after it
 * was completed); reverify from engine.md section 8 (a completed step the diver must confirm
 * again, or reopen, after the run sat idle).
 */
export type StepVisualState = "pending" | "active" | "completed" | "skipped" | "stale" | "reverify";

interface StateStyle {
  readonly tone: StatusTone;
  readonly label: string;
  readonly glyph: () => ReactNode;
}

const STATES: Record<StepVisualState, StateStyle> = {
  pending: { tone: "pending", label: "Pending", glyph: () => <PendingIcon /> },
  active: { tone: "active", label: "Now", glyph: () => <ActiveIcon /> },
  completed: { tone: "confirmed", label: "Done", glyph: () => <CheckIcon /> },
  skipped: { tone: "caution", label: "Skipped", glyph: () => <SkipIcon /> },
  stale: { tone: "caution", label: "Redo", glyph: () => <RedoIcon /> },
  reverify: { tone: "caution", label: "Recheck", glyph: () => <HourglassIcon /> },
};

/** Caution states show their own glyph in the badge, so skipped, stale, and recheck differ by shape. */
const OWN_GLYPH_IN_BADGE: ReadonlySet<StepVisualState> = new Set(["skipped", "stale", "reverify"]);

/** A source a step note cites, as a link that shows its title. */
export interface StepNoteSource {
  readonly title: string;
  readonly url: string;
  /** The section, page, or figure that carries the claim. */
  readonly where?: string;
}

/**
 * A step note ("Why this matters"), with every word supplied by the caller: src/ui holds no note
 * wording. Shown on request, in place, in the neutral information treatment.
 */
export interface StepNoteView {
  /** The control's word, for example "Why". */
  readonly label: string;
  /** The panel's heading, for example "Why this matters". */
  readonly heading: string;
  readonly text: string;
  /** Says the note is this app's explanation and not the manufacturer's text. */
  readonly provenance: string;
  /** Introduces the links, for example "Sources". */
  readonly sourcesLabel: string;
  readonly sources: readonly StepNoteSource[];
  /** Appended to each link for screen readers, for example "opens in a new tab". */
  readonly newTabLabel: string;
}

/** The mark for a step this app added (`origin: "app"`), with every word supplied by the caller. */
export interface AddedStepView {
  /** The badge's words, for example "Added by this app". */
  readonly label: string;
  /** The step's `originNote`: where the step comes from. */
  readonly note?: string;
}

/** The neutral badge that marks a step this app added: a tag glyph, never the caution color. */
export function AddedBadge({ label }: { readonly label: string }) {
  return <StatusBadge icon={<TagIcon />} tone="neutral">{label}</StatusBadge>;
}

/**
 * Where an added step comes from, for a screen that names the step outside a card or a row: the
 * hold point after an idle gap, a run's next step on Today, the next step after a pause point. It
 * takes a line of its own, also inside a wrapping row, and sits beside the badge.
 */
export function OriginNote({ note }: { readonly note: string }) {
  return <span className="bf-origin-note"><TagIcon />{note}</span>;
}

/** The "Why" control: a real button that opens and closes the note panel in place. */
function NoteToggle({ note, open, panelId, onToggle }: { readonly note: StepNoteView; readonly open: boolean; readonly panelId: string; readonly onToggle: () => void }) {
  return (
    <button aria-controls={panelId} aria-expanded={open} className="bf-note-toggle" onClick={onToggle} type="button">
      <InfoIcon />
      <span>{note.label}</span>
      <ChevronRightIcon className="bf-icon bf-note-toggle__chevron" />
    </button>
  );
}

/** The opened note: heading, text, whose explanation it is, and the sources as links. */
function NotePanel({ note, id, headingLevel }: { readonly note: StepNoteView; readonly id: string; readonly headingLevel: "h3" | "h4" }) {
  const Heading = headingLevel;
  return (
    <section aria-labelledby={`${id}-heading`} className="bf-note" id={id}>
      <Heading className="bf-note__heading" id={`${id}-heading`}>{note.heading}</Heading>
      <p className="bf-note__text">{note.text}</p>
      <p className="bf-note__provenance">{note.provenance}</p>
      {note.sources.length > 0 && (
        <div className="bf-note__sources">
          <p className="bf-note__sources-label">{note.sourcesLabel}</p>
          <ul>
            {note.sources.map((source) => (
              <li key={`${source.url}#${source.where ?? ""}`}>
                <a href={source.url} rel="noopener noreferrer" target="_blank">
                  <span>{source.title}</span>
                  <ExternalIcon />
                  <span className="bf-sr-only"> ({note.newTabLabel})</span>
                </a>
                {source.where && <span className="bf-note__where">{source.where}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function useNoteState(defaultOpen: boolean | undefined) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const panelId = useId();
  return { open, panelId, toggle: () => setOpen((value) => !value) };
}

export function stepStateLabel(state: StepVisualState): string {
  return STATES[state].label;
}

/** The state mark at the start of a row: its shape and glyph differ per state, not only its color. */
export function StepGlyph({ state }: { readonly state: StepVisualState }) {
  return <span aria-hidden="true" className="bf-step-glyph" data-state={state}>{STATES[state].glyph()}</span>;
}

/**
 * Where a step sits in its list. The official number says it alone while it matches the place; once
 * they part (a step that does not apply, a step this app added) the place follows in brackets.
 */
function placeOf(officialNumber: number | null, position: { readonly index: number; readonly total: number } | undefined): string {
  if (position === undefined) return officialNumber === null ? "Unnumbered" : `Step ${String(officialNumber)}`;
  const place = `${String(position.index)} of ${String(position.total)}`;
  if (officialNumber === null) return `Item ${place}`;
  return officialNumber === position.index ? `Step ${place}` : `Step ${String(officialNumber)} (${place})`;
}

export interface ProgressSection {
  readonly id: string;
  readonly steps: readonly { readonly id: string; readonly state: StepVisualState }[];
}

/**
 * The list as a strip: one segment for each step that applies, grouped by section. Decorative: the
 * caller says the same in words. The states differ by shape as well as color: the step in focus is
 * taller, a skipped, stale, or recheck step is broken, and a pending one is thin.
 */
export function ProgressStrip({ sections }: { readonly sections: readonly ProgressSection[] }) {
  return (
    <div aria-hidden="true" className="bf-strip">
      {sections.map((section) => (
        <div className="bf-strip__section" key={section.id} style={{ "--bf-steps": String(section.steps.length) } as CSSProperties}>
          {section.steps.map((step) => <span className="bf-strip__step" data-state={step.state} key={step.id} />)}
        </div>
      ))}
    </div>
  );
}

export interface RecordedValue {
  readonly label: string;
  /** Exactly as typed, with its unit. */
  readonly value: string;
  readonly flag?: ReactNode;
  /** Marks a value whose field this app added, beside its label. */
  readonly mark?: FieldMarkView;
}

export interface StepCardProps {
  readonly state: StepVisualState;
  readonly officialNumber: number | null;
  /** The checklist, for example "Assembly". */
  readonly listTitle: string;
  readonly sectionTitle?: string;
  /** Position among the steps that apply, for example { index: 12, total: 34 }. */
  readonly position?: { readonly index: number; readonly total: number };
  readonly action: string;
  readonly detail?: ReactNode;
  /** Entry fields, shown while the step is pending or active. */
  readonly children?: ReactNode;
  readonly timer?: ReactNode;
  /** What was recorded, shown once the step is completed or stale. */
  readonly recorded?: readonly RecordedValue[];
  /** One line under what was recorded, for example the content's sentence for a step whose fields are all added. */
  readonly recordedNote?: string;
  /** When the standing completion was recorded, already formatted, for example "09:14". */
  readonly completedAt?: string;
  readonly skippedReason?: string;
  /** Why a stale step must be redone. */
  readonly staleNote?: ReactNode;
  /** For a step awaiting re-verification: the step's `reverify` text from the text pack. */
  readonly reverifyText?: string;
  /** Introduces the re-verification text, for example "Confirm now". */
  readonly reverifyLabel?: string;
  /** A step note; with none, no "Why" control is shown. */
  readonly note?: StepNoteView;
  /** Opens the note at first render, for the gallery. Opening it changes nothing about the step. */
  readonly noteOpen?: boolean;
  /** Marks a step this app added. */
  readonly added?: AddedStepView;
  /** The list's progress, above the step's place in it. */
  readonly progress?: ReactNode;
  /** A Callout or flags shown above the actions. */
  readonly notices?: ReactNode;
  /** The way to the step before this one, at the start of the primary action's row. */
  readonly backAction?: ReactNode;
  readonly primaryAction?: ReactNode;
  readonly secondaryActions?: ReactNode;
}

/** The one step in focus: its place in the list, the action in large type, detail, fields, timer, actions. */
export function StepCard(props: StepCardProps) {
  const { state, officialNumber, listTitle, sectionTitle, position, action, detail, children, timer, recorded, recordedNote, completedAt, skippedReason, staleNote, reverifyText, reverifyLabel, note, noteOpen, added, progress, notices, backAction, primaryAction, secondaryActions } = props;
  const style = STATES[state];
  const showEntry = state === "pending" || state === "active";
  const showRecorded = state === "completed" || state === "stale" || state === "reverify";
  const noteState = useNoteState(noteOpen);
  return (
    <article aria-label={`${officialNumber === null ? "Unnumbered step" : `Step ${officialNumber}`}: ${style.label}`} className="bf-step-card" data-state={state}>
      <header className="bf-step-card__header">
        {progress}
        <p className="bf-step-card__context">{sectionTitle === undefined ? listTitle : `${listTitle}, ${sectionTitle}`}</p>
        <p className="bf-step-card__position">{placeOf(officialNumber, position)}</p>
      </header>
      {(added || !showEntry) && (
        <span className="bf-step-card__badges">
          {!showEntry && (
            <StatusBadge icon={OWN_GLYPH_IN_BADGE.has(state) ? style.glyph() : undefined} tone={style.tone}>
              {style.label}
              {state === "completed" && completedAt ? ` ${completedAt}` : ""}
            </StatusBadge>
          )}
          {added && <AddedBadge label={added.label} />}
        </span>
      )}
      <h2 className="bf-step-card__action">{action}</h2>
      {added?.note && <p className="bf-step-card__origin"><TagIcon />{added.note}</p>}
      {detail && <div className="bf-step-card__detail">{detail}</div>}
      {state === "stale" && staleNote && <div className="bf-step-card__stale">{staleNote}</div>}
      {state === "reverify" && reverifyText && (
        <p className="bf-step-card__reverify">{reverifyLabel && <span>{reverifyLabel}</span>}{reverifyText}</p>
      )}
      {showEntry && children && <div className="bf-step-card__fields">{children}</div>}
      {timer && <div className="bf-step-card__timer">{timer}</div>}
      {showRecorded && recorded && recorded.length > 0 && (
        <dl className="bf-recorded" data-stale={state === "stale" ? "" : undefined}>
          {recorded.map((entry) => (
            <div className="bf-recorded__item" key={entry.label}>
              <dt>{entry.label}{entry.mark && <> <AddedFieldMark mark={entry.mark} /></>}</dt>
              <dd>
                <span className="bf-recorded__value">{entry.value}</span>
                {entry.flag}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {showRecorded && recorded && recorded.length > 0 && recordedNote && <p className="bf-fields-note"><TagIcon />{recordedNote}</p>}
      {state === "skipped" && skippedReason && (
        <p className="bf-step-card__reason"><span>Reason</span>{skippedReason}</p>
      )}
      {notices && <div className="bf-step-card__notices">{notices}</div>}
      {(backAction || primaryAction || secondaryActions || note) && (
        <footer className="bf-step-card__actions">
          {(backAction || primaryAction) && <div className="bf-action-row">{backAction}{primaryAction}</div>}
          {(secondaryActions || note) && (
            <div className="bf-step-card__secondary">
              {secondaryActions}
              {note && <NoteToggle note={note} onToggle={noteState.toggle} open={noteState.open} panelId={noteState.panelId} />}
            </div>
          )}
          {note && noteState.open && <NotePanel headingLevel="h3" id={noteState.panelId} note={note} />}
        </footer>
      )}
    </article>
  );
}

export interface StepRowProps {
  readonly state: StepVisualState;
  readonly officialNumber: number | null;
  readonly action: string;
  /** A short line: the recorded value, the skip reason, or why a redo is needed. */
  readonly summary?: ReactNode;
  /** When the step was completed, already formatted. */
  readonly time?: string;
  /** An InlineFlag, for example a value outside its range. */
  readonly flag?: ReactNode;
  readonly onOpen?: () => void;
  /** A step note; with none, no "Why" control is shown. */
  readonly note?: StepNoteView;
  readonly noteOpen?: boolean;
  /** Marks a step this app added. The row shows the badge and the origin note, as the card does. */
  readonly added?: AddedStepView;
}

/**
 * A compact row for the overview. The whole row opens the step. The action line holds the glyph,
 * the number, the action, and the state; recorded values, flags, skip reasons, and an added step's
 * origin note sit beneath it across the row's full width, inside the same target. A step with a
 * note has an icon-only "Why" button at the end of the row, outside the row's target, named by the
 * note's control word; the opened note appears beneath the row.
 */
export function StepRow({ state, officialNumber, action, summary, time, flag, onOpen, note, noteOpen, added }: StepRowProps) {
  const style = STATES[state];
  const noteState = useNoteState(noteOpen);
  const details = summary !== undefined || flag !== undefined || added?.note !== undefined;
  const content = (
    <>
      <StepGlyph state={state} />
      <span className="bf-step-row__number">{officialNumber ?? <span className="bf-sr-only">Unnumbered</span>}</span>
      <span className="bf-step-row__body">
        <span className="bf-step-row__action">{action}</span>
        {added && <span className="bf-step-row__added"><AddedBadge label={added.label} /></span>}
      </span>
      <span className="bf-step-row__state">
        <span className="bf-step-row__label">{style.label}</span>
        {time && <span className="bf-step-row__time">{time}</span>}
      </span>
      {onOpen && <ChevronRightIcon className="bf-icon bf-step-row__chevron" />}
      {details && (
        <span className="bf-step-row__details">
          {added?.note && <span className="bf-step-row__origin">{added.note}</span>}
          {summary && <span className="bf-step-row__summary">{summary}</span>}
          {flag}
        </span>
      )}
    </>
  );
  return (
    <li className="bf-step-row" data-state={state}>
      <div className="bf-step-row__line">
        {onOpen
          ? <button aria-current={state === "active" ? "step" : undefined} className="bf-step-row__hit" onClick={onOpen} type="button">{content}</button>
          : <div className="bf-step-row__hit">{content}</div>}
        {note && (
          <button aria-controls={noteState.panelId} aria-expanded={noteState.open} aria-label={note.label} className="bf-step-row__why" onClick={noteState.toggle} type="button">
            <InfoIcon />
          </button>
        )}
      </div>
      {note && noteState.open && (
        <div className="bf-step-row__note">
          <NotePanel headingLevel="h4" id={noteState.panelId} note={note} />
        </div>
      )}
    </li>
  );
}

/** The overview list that holds StepRow items. */
export function StepList({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return <ol aria-label={label} className="bf-step-list">{children}</ol>;
}

export interface ResumePanelProps {
  /** For example "Run resumed after a gap". */
  readonly title: string;
  /** How long the run sat, already formatted, for example "2 h 41 min". */
  readonly gap: string;
  /** For example "Idle". */
  readonly gapLabel: string;
  /** How many completed steps await re-verification. */
  readonly awaiting: number;
  /** For example "Steps to recheck". */
  readonly awaitingLabel: string;
  /** What the diver does next, in the caller's words. */
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
}

/**
 * Shown when a run comes back after an idle gap (engine.md section 8): how long it sat and how
 * many steps await a recheck. The caution treatment, with the hourglass of the recheck state.
 */
export function ResumePanel({ title, gap, gapLabel, awaiting, awaitingLabel, children, actions }: ResumePanelProps) {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className="bf-resume">
      <header className="bf-resume__header">
        <span aria-hidden="true" className="bf-resume__icon"><HourglassIcon /></span>
        <h2 className="bf-resume__title" id={`${id}-title`}>{title}</h2>
      </header>
      <dl className="bf-resume__figures">
        <div><dt>{gapLabel}</dt><dd>{gap}</dd></div>
        <div><dt>{awaitingLabel}</dt><dd>{awaiting}</dd></div>
      </dl>
      {children && <div className="bf-resume__text">{children}</div>}
      {actions && <div className="bf-resume__actions">{actions}</div>}
    </section>
  );
}
