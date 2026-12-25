import { CheckIcon, FlagIcon, OverrideIcon, StatusBadge, TimerIcon } from "barefoot-design";
import type { CSSProperties, ReactNode } from "react";
import { formatDuration, spokenDuration, timerView, type TimerPhase } from "./timerModel";

export interface TimerProps {
  /** What is being timed, for example "Oxygen-control check". */
  readonly label: string;
  readonly minimumSeconds: number;
  readonly startedAt?: number;
  readonly endedAt?: number;
  /** The current time; the caller re-renders once a second while the timer runs. */
  readonly now: number;
  /** The override reason, when the step was finished before the minimum. */
  readonly overrideReason?: string;
  readonly actions?: ReactNode;
}

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const PHASE_BADGES: Record<TimerPhase, () => ReactNode> = {
  idle: () => <StatusBadge tone="pending">Not started</StatusBadge>,
  running: () => <StatusBadge tone="active">Running</StatusBadge>,
  // Still gold: reaching the minimum confirms nothing. Green and the check wait for the diver.
  reached: () => <StatusBadge icon={<FlagIcon />} tone="active">Minimum reached</StatusBadge>,
  "finished-early": () => <StatusBadge icon={<OverrideIcon />} tone="caution">Finished early</StatusBadge>,
  finished: () => <StatusBadge tone="confirmed">Done</StatusBadge>,
};

/**
 * Time remaining to the minimum, then time past it. Reaching the minimum changes the badge (a flag
 * and the words "Minimum reached"), the sign of the count (a leading plus), its caption, the
 * border's weight, and the track's end mark (a flag), so the change never rests on color. The
 * timer stays gold until the diver completes the step; only then do green and the check appear.
 */
export function Timer({ label, minimumSeconds, startedAt, endedAt, now, overrideReason, actions }: TimerProps) {
  const view = timerView({ minimumSeconds, startedAt, endedAt, now });
  const minimum = formatDuration(minimumSeconds);
  let digits: string;
  let caption: string;
  switch (view.phase) {
    case "idle":
      digits = minimum;
      caption = "Start the timer as the step begins.";
      break;
    case "running":
      digits = formatDuration(view.remainingSeconds);
      caption = `To the ${minimum} minimum`;
      break;
    case "reached":
      digits = `+${formatDuration(view.overSeconds)}`;
      caption = `Past the ${minimum} minimum`;
      break;
    case "finished-early":
      digits = formatDuration(view.elapsedSeconds);
      caption = `Ran ${formatDuration(view.elapsedSeconds)} of the ${minimum} minimum`;
      break;
    default:
      digits = formatDuration(view.elapsedSeconds);
      caption = `Ran ${formatDuration(view.elapsedSeconds)}, minimum ${minimum}`;
  }
  const announcement = view.phase === "reached" ? `${label}: minimum of ${spokenDuration(minimumSeconds)} reached.` : "";
  const progress = { "--bf-progress": String(view.fraction) } as CSSProperties;
  return (
    <section aria-label={label} className="bf-timer" data-phase={view.phase}>
      <header className="bf-timer__header">
        <span className="bf-timer__label"><TimerIcon />{label}</span>
        {PHASE_BADGES[view.phase]()}
      </header>
      <div className="bf-timer__readout">
        <span className="bf-timer__digits" role="timer" aria-label={`${view.phase === "idle" ? "Minimum" : caption}: ${spokenDuration(view.phase === "reached" ? view.overSeconds : view.phase === "running" ? view.remainingSeconds : view.phase === "idle" ? minimumSeconds : view.elapsedSeconds)}`}>
          {digits}
        </span>
        <span className="bf-timer__caption">{caption}</span>
      </div>
      <div aria-hidden="true" className="bf-timer__track" style={progress}>
        <span className="bf-timer__fill" />
        <span className="bf-timer__goal">{view.phase === "finished" ? <CheckIcon /> : view.minimumReached ? <FlagIcon /> : null}</span>
      </div>
      <p className="bf-timer__meta">
        <span>Minimum {minimum}</span>
        {startedAt !== undefined && <span>Started {clock.format(startedAt)}</span>}
        {startedAt !== undefined && view.phase !== "idle" && <span>Elapsed {formatDuration(view.elapsedSeconds)}</span>}
      </p>
      {/* Always shown when one was recorded: a clock set back can make an early finish read as done. */}
      {overrideReason && (
        <p className="bf-timer__override"><span>Override reason</span>{overrideReason}</p>
      )}
      {actions && <div className="bf-timer__actions">{actions}</div>}
      <span aria-live="polite" className="bf-sr-only">{announcement}</span>
    </section>
  );
}
