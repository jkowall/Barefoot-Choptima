import type { ReactNode } from "react";
import { StatusBadge, type StatusTone } from "./feedback";
import { ActiveIcon, CheckIcon, ChevronRightIcon, PendingIcon, RedoIcon, SkipIcon } from "./icons";

/**
 * How a step looks. Pending and active come from the run's position; completed and skipped from
 * the engine's StepStatus; stale from engine.md 5.10 (an answer it depended on changed after it
 * was completed).
 */
export type StepVisualState = "pending" | "active" | "completed" | "skipped" | "stale";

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
};

export function stepStateLabel(state: StepVisualState): string {
  return STATES[state].label;
}

/** The state mark at the start of a row: its shape and glyph differ per state, not only its color. */
export function StepGlyph({ state }: { readonly state: StepVisualState }) {
  return <span aria-hidden="true" className="bf-step-glyph" data-state={state}>{STATES[state].glyph()}</span>;
}

/** The official step number, or a mark that the official list has none here. */
function OfficialNumber({ value, size }: { readonly value: number | null; readonly size: "large" | "small" }) {
  return (
    <span className={`bf-official bf-official--${size}`}>
      <span className="bf-official__caption">{value === null ? "Unnumbered" : "Step"}</span>
      {value !== null && <span className="bf-official__number">{value}</span>}
    </span>
  );
}

export interface RecordedValue {
  readonly label: string;
  /** Exactly as typed, with its unit. */
  readonly value: string;
  readonly flag?: ReactNode;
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
  /** When the standing completion was recorded, already formatted, for example "09:14". */
  readonly completedAt?: string;
  readonly skippedReason?: string;
  /** Why a stale step must be redone. */
  readonly staleNote?: ReactNode;
  /** A Callout or flags shown above the actions. */
  readonly notices?: ReactNode;
  readonly primaryAction?: ReactNode;
  readonly secondaryActions?: ReactNode;
}

/** The one step in focus: official number, action in large type, detail, fields, timer, actions. */
export function StepCard(props: StepCardProps) {
  const { state, officialNumber, listTitle, sectionTitle, position, action, detail, children, timer, recorded, completedAt, skippedReason, staleNote, notices, primaryAction, secondaryActions } = props;
  const style = STATES[state];
  const showEntry = state === "pending" || state === "active";
  return (
    <article aria-label={`${officialNumber === null ? "Unnumbered step" : `Step ${officialNumber}`}: ${style.label}`} className="bf-step-card" data-state={state}>
      <header className="bf-step-card__header">
        <p className="bf-step-card__context">
          <span>{listTitle}</span>
          {sectionTitle && <span>{sectionTitle}</span>}
        </p>
        {position && <p className="bf-step-card__position">{position.index} of {position.total}</p>}
      </header>
      <div className="bf-step-card__lead">
        <OfficialNumber size="large" value={officialNumber} />
        <StatusBadge icon={state === "skipped" || state === "stale" ? style.glyph() : undefined} tone={style.tone}>
          {style.label}
          {state === "completed" && completedAt ? ` ${completedAt}` : ""}
        </StatusBadge>
      </div>
      <h2 className="bf-step-card__action">{action}</h2>
      {detail && <div className="bf-step-card__detail">{detail}</div>}
      {state === "stale" && staleNote && <div className="bf-step-card__stale">{staleNote}</div>}
      {showEntry && children && <div className="bf-step-card__fields">{children}</div>}
      {timer && <div className="bf-step-card__timer">{timer}</div>}
      {(state === "completed" || state === "stale") && recorded && recorded.length > 0 && (
        <dl className="bf-recorded" data-stale={state === "stale" ? "" : undefined}>
          {recorded.map((entry) => (
            <div className="bf-recorded__item" key={entry.label}>
              <dt>{entry.label}</dt>
              <dd>
                <span className="bf-recorded__value">{entry.value}</span>
                {entry.flag}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {state === "skipped" && skippedReason && (
        <p className="bf-step-card__reason"><span>Reason</span>{skippedReason}</p>
      )}
      {notices && <div className="bf-step-card__notices">{notices}</div>}
      {(primaryAction || secondaryActions) && (
        <footer className="bf-step-card__actions">
          {secondaryActions && <div className="bf-step-card__secondary">{secondaryActions}</div>}
          {primaryAction && <div className="bf-step-card__primary">{primaryAction}</div>}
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
}

/** A compact row for the overview. The whole row opens the step. */
export function StepRow({ state, officialNumber, action, summary, time, flag, onOpen }: StepRowProps) {
  const style = STATES[state];
  const content = (
    <>
      <StepGlyph state={state} />
      <span className="bf-step-row__number">{officialNumber ?? <span className="bf-sr-only">Unnumbered</span>}</span>
      <span className="bf-step-row__body">
        <span className="bf-step-row__action">{action}</span>
        {summary && <span className="bf-step-row__summary">{summary}</span>}
        {flag}
      </span>
      <span className="bf-step-row__state">
        <span className="bf-step-row__label">{style.label}</span>
        {time && <span className="bf-step-row__time">{time}</span>}
      </span>
      {onOpen && <ChevronRightIcon className="bf-icon bf-step-row__chevron" />}
    </>
  );
  return (
    <li className="bf-step-row" data-state={state}>
      {onOpen
        ? <button aria-current={state === "active" ? "step" : undefined} className="bf-step-row__hit" onClick={onOpen} type="button">{content}</button>
        : <div className="bf-step-row__hit">{content}</div>}
    </li>
  );
}

/** The overview list that holds StepRow items. */
export function StepList({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return <ol aria-label={label} className="bf-step-list">{children}</ol>;
}
