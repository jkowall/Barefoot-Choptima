/**
 * The words that belong to the app itself: navigation, first run, Today, and the runner's own
 * controls. Words about a step, a timer, a cell, or a reading never live here: they come from the
 * text pack (src/checklists) and the wording modules (src/engine/cells/messages.ts). The few lines
 * here that frame a recorded value (a range flag, a count) are built only from the content's own
 * values and say nothing about what a value means for the unit.
 *
 * Rules every string follows (AGENTS.md): no verdict ("safe", "ready", "pass", "good", "all
 * clear"), no em or en dashes, and nothing that describes a planned feature as present.
 */
import type { CommandError } from "../engine";
import type { ExpectedRange } from "../checklists/types";

export const APP_NAME = "Barefoot Choptima";

/** Read out while the app opens its storage. */
export const LOADING = "Loading";

export const NAV = {
  today: "Today",
  run: "Run",
  cells: "Cells",
  status: "Status",
  history: "History",
  settings: "Settings",
} as const;

export const FIRST_RUN = {
  eyebrow: "Before you start",
  title: "Read this first",
  intro: "Barefoot Choptima is a checklist for the Dive Rite O2ptima CM chest-mount rebreather. Before you use it, read and accept each point.",
  points: [
    "This app is unofficial. It is not affiliated with or endorsed by Dive Rite.",
    "It does not replace your training or the manufacturer's documentation.",
    "The manufacturer's current checklist and manual are authoritative. Every list links to the official document.",
    "The app records what you did and what you typed. It never says a unit is safe to dive.",
  ],
  accept: "I have read this and accept it",
  setupEyebrow: "Setup",
  setupTitle: "Your unit",
  setupIntro: "These choices are stored on this device. Nothing leaves it.",
  generationLabel: "Unit generation",
  generationHint: "The lists differ between generations. Choose the generation of your unit. New runs use it.",
  generationOptions: { gen1: "First generation", gen2: "Second generation" },
  pressureLabel: "Pressure unit",
  pressureHint: "Pressures are recorded in this unit, exactly as typed. A recorded value is never converted.",
  finish: "Save and continue",
  back: "Back",
  required: "Choose one to continue.",
  storageNote: "Stored on this device only. Local storage is not a backup.",
} as const;

export const GENERATION_SHORT = { gen1: "Gen 1", gen2: "Gen 2" } as const;

export const TODAY = {
  title: "Today",
  inProgress: "In progress",
  continue: "Continue",
  atStep: "Next",
  noPending: "Every step is done or skipped. Finish the list to record it.",
  idle: "Idle",
  started: "Started",
  suggestedTitle: "Suggested next",
  suggestedNote: "A suggestion from what this device has recorded. Any list can be started below.",
  start: (title: string) => `Start ${title}`,
  orStart: "Or",
  buildTitle: "Last build",
  buildNone: "No build is recorded on this device.",
  buildCompleted: "Completed",
  prebreathe: "Prebreathe step",
  ago: (text: string) => `${text} ago`,
  staleTitle: "The last build is older than your stale-build setting",
  staleBody: (age: string, limit: string) => `It was completed ${age} ago. Your setting is ${limit}. This setting is your own choice: no published validity window exists.`,
  dueTitle: "Cells due",
  dueNone: "No registered cell is expired, within 60 days of expiry, marked suspect, or missing its dates.",
  dueNoCells: "No cells are registered on this device. The lists record readings by position without them.",
  position: (position: string) => `Position ${position}`,
  spare: "Spare",
  serial: "Serial",
  listsTitle: "All lists",
  listsNote: "Each list runs one step at a time. The official document is linked from every list.",
  officialDocument: "Official document",
  opensNewTab: "opens in a new tab",
} as const;

/** Why a list is suggested, keyed by the reason the suggestion logic returns. */
export const SUGGESTION_REASONS = {
  "no-build": "No build is recorded on this device.",
  "build-stale": "The last build is older than your stale-build setting.",
  "after-build": "A build was completed. Preflight comes before every entry.",
  "after-preflight": "A Preflight was completed. After the dive, run the after-dive items.",
  "after-dive": "The after-dive items were completed. Before the next dive, run Survival and then Preflight. Once the day's diving is over, run the end-of-day items.",
  "after-day": "The end-of-day items were completed. The next diving day starts with a build.",
} as const;

export const ACKNOWLEDGE = {
  expiredTitle: "Start a build with an expired cell?",
  expiredBody: "A cell in service is past its expiry date. Starting records this acknowledgement in the run, with the time and the cell.",
  staleTitle: "Start Preflight with no recent build?",
  staleNone: "No build is recorded on this device.",
  staleOld: (age: string, limit: string) => `The last build was completed ${age} ago. Your stale-build setting is ${limit}.`,
  staleBody: "Starting records this acknowledgement in the run, with the time.",
  confirm: "Record the acknowledgement and start",
} as const;

export const RUNNER = {
  allSteps: "All steps",
  backToStep: "Back to the step",
  progress: (done: number, total: number) => `${done} of ${total} done or skipped`,
  complete: (number: number | null) => (number === null ? "Complete this step" : `Complete step ${number}`),
  completeAgain: (number: number | null) => (number === null ? "Complete this step again" : `Complete step ${number} again`),
  skip: "Skip",
  reopen: "Reopen to correct",
  reopenToRedo: "Reopen to redo",
  addNote: "Add a note",
  startTimer: "Start the timer",
  restartTimer: "Restart",
  stopTimer: "Stop the timer",
  finishEarly: "Finish early",
  stopTimerTitle: "Stop the timer?",
  stopTimerBody: (ran: string) => `The timer has run ${ran}. Stopping clears it, and that time will not count toward the minimum.`,
  stopTimerConfirm: "Stop the timer",
  restartTimerTitle: "Restart the timer?",
  restartTimerBody: (ran: string) => `The timer has run ${ran}. Restarting starts it again from zero, and the time that has run will not count toward the minimum.`,
  restartTimerConfirm: "Restart the timer",
  timerWaiting: "Available when the minimum is reached. To finish before it, use Finish early.",
  timerNotStarted: "Start the timer to begin this step.",
  missingValues: (labels: string) => `Type a value for ${labels} to complete this step.`,
  invalidNumber: "Type the number as the display shows it: digits, and one decimal point or comma.",
  noLongerApplies: "No longer applies",
  recordedTitle: "Recorded",
  noValues: "No values to record at this step.",
  skipTitle: (label: string) => `Skip ${label}`,
  skipDescription: "The step is marked skipped. The reason is saved in the run record exactly as written.",
  skipConfirm: "Record the skip",
  reopenTitle: (label: string) => `Reopen ${label}`,
  reopenDescription: "The step returns to pending. Its earlier completion stays in the run log. A reason is optional.",
  reopenConfirm: "Reopen the step",
  overrideTitle: "Finish the timer early",
  overrideDescription: (ran: string, minimum: string) => `The minimum is ${minimum} and ${ran} has run. Finishing now writes an override, with your reason, to the run log.`,
  overrideConfirm: "Record the override and complete",
  noteTitle: "Add a note",
  noteLabel: "Note",
  noteDescription: "The note is added to the run record exactly as written, with the time.",
  noteConfirm: "Add the note",
  stepLabel: (number: number | null, position: number) => (number === null ? `item ${position}` : `step ${number}`),
  staleTitle: "An earlier answer changed after this step was completed",
  staleBody: "Reopen this step and complete it again, so its record matches the answer it depends on.",
  redo: "Reopen to redo",
  pauseTitle: (section: string) => `${section}: done`,
  pauseDone: (completed: number, skipped: number) => `${completed} completed, ${skipped} skipped in this section.`,
  pauseNext: "Next",
  pauseContinue: (section: string) => `Continue to ${section}`,
  finishTitle: "Every step is done or skipped",
  finishBody: "Finishing records the end of the list and the cell check thresholds in use. A finished list cannot be continued; notes can still be added.",
  finish: (title: string) => `Finish ${title}`,
  abandon: "Abandon the run",
  abandonTitle: "Abandon this run?",
  abandonBody: "The run is kept on this device, marked abandoned, with every step recorded so far. It cannot be continued.",
  abandonConfirm: "Abandon the run",
  noRun: "No run is open",
  noRunBody: "Start a list from Today.",
  goToday: "Go to Today",
  addedNotePrefix: "Added",
  stepsLabel: "Steps",
  officialNumberMissing: "Unnumbered",
  timerReachedAnnouncement: (label: string) => `${label}: minimum reached.`,
  working: "Saving",
  marked: "Marked",
  notMarked: "Not marked",
  progressLabel: "Progress",
  sectionLabel: "Section",
} as const;

export const RESUME = {
  title: "This run sat idle",
  gapLabel: "Sat idle",
  awaitingLabel: "Steps to recheck",
  body: "Nothing can be recorded until you record your return. Then each step listed is confirmed again or reopened, before the run continues.",
  record: "Record the return",
  recheckTitle: "Recheck before you continue",
  recheckBody: "Confirm each step again, or reopen it to redo it. Confirming records a confirmation only: what was recorded stays as it was.",
  heldAt: "Held at",
  confirm: (label: string) => `Confirm ${label} again`,
  recheckNow: "Recheck now",
  noneAwaiting: "No step needs a recheck. Record the return to continue.",
} as const;

export const SUMMARY = {
  finishedTitle: (title: string) => `${title} finished`,
  abandonedTitle: (title: string) => `${title} abandoned`,
  openStepsTitle: (title: string) => `${title} finished with open steps`,
  finishedAt: "Finished",
  abandonedAt: "Abandoned",
  startedAt: "Started",
  duration: "Duration",
  completed: "Completed",
  skipped: "Skipped",
  overridden: "Timers finished early",
  flagged: "Values outside their range",
  valuesTitle: "Recorded values",
  noValues: "No values were recorded in this list.",
  flagsTitle: "Flags",
  noFlags: "No value outside its expected range was recorded.",
  skippedTitle: "Skipped steps",
  overridesTitle: "Timers finished early",
  reason: "Reason",
  acknowledgementsTitle: "Acknowledgements",
  notesTitle: "Notes",
  anomaliesTitle: "Anomalies",
  anomalyWords: {
    "duplicate-start": "A second start event was not applied.",
    "after-run-ended": "An event after the end of the run was not applied.",
    "before-run-started": "An event before the start of the run was not applied.",
    "conflicting-id": "Two different events shared one id; one was kept by a fixed rule.",
  },
  cellCheckTitle: "Cell check",
  thresholdsTitle: "Thresholds this run recorded",
  thresholdBetween: "Between cells",
  thresholdAbsolute: "Against the expected ratio",
  thresholdDefault: "default",
  thresholdDiffers: (value: string) => `differs from the default ${value}`,
  causes: "Likely causes, most likely first",
  next: "Suggested next",
  officialDocument: "Official document",
  backToday: "Go to Today",
  openSteps: "Merged records left steps open in this run. They are listed in the overview.",
  acknowledgementKinds: { "expired-cell": "Started with an expired cell", "stale-build": "Started with no recent build" },
  ackPosition: (position: string) => `Position ${position}`,
  ackSerial: (serial: string) => `serial ${serial}`,
  ackExpired: (date: string) => `expired on ${date}`,
  ackNoBuild: (setting: string) => `No build was recorded on this device. The stale-build setting was ${setting}.`,
  ackOldBuild: (age: string, setting: string) => `The last build had been completed ${age} before. The stale-build setting was ${setting}.`,
  ackUnreadable: "The details of this acknowledgement could not be read.",
  ranOf: (ran: string, minimum: string) => `Ran ${ran} of the ${minimum} minimum`,
  stepsDisclosure: (count: number) => `All ${String(count)} steps`,
  recordTitle: "The record",
  outOfRange: "Out of range",
} as const;

export const PLACEHOLDER = {
  title: "Not built yet",
  body: "This screen is not part of this build. Runs, readings, and settings you record are kept on this device.",
} as const;

export const SETTINGS_PAGE = {
  title: "Settings",
  aboutTitle: "About",
  version: (version: string) => `Version ${version}`,
  projectLinks: "Project links",
  legal: "Legal",
  newTab: "opens in a new tab",
  storageTitle: "Storage",
  storageBody: "Everything is stored on this device only. Local storage is not a backup: clearing site data or losing the device removes it.",
} as const;

export const ERRORS = {
  /** Only when the database cannot be opened at all, at start. */
  storageTitle: "Storage could not be opened",
  storageBody: "This browser did not allow the app to open its local database. Nothing was changed.",
  /** The engine refused the action. */
  commandTitle: "Not recorded",
  /** A write to this device failed. */
  notSavedTitle: "Not saved",
  notSavedBody: "The action was not saved on this device, so nothing was recorded. Try again.",
  /** A run whose content version this build does not hold. */
  unknownVersionTitle: "This run cannot be shown here",
  unknownVersionBody: "This run was made with a list version this build does not hold, so it cannot be shown here. Its records are kept on this device and are in the export.",
} as const;

/** What a command error means, in the app's words. The engine has already decided; nothing changed. */
export function commandErrorText(error: CommandError | { readonly code: string }): string {
  switch (error.code) {
    case "missing-value":
      return "A required field has no value.";
    case "invalid-number":
      return "A number could not be read. Type it as the display shows it.";
    case "invalid-choice":
    case "invalid-value":
    case "unexpected-value":
      return "A value does not fit its field.";
    case "text-too-long":
      return "A text is longer than its field allows.";
    case "timer-not-started":
      return "Start the timer first.";
    case "timer-minimum-not-met":
      return "The timer's minimum has not been reached.";
    case "reason-too-short":
      return "Write a reason of at least 3 characters.";
    case "idle-gap":
      return "The run sat idle past your setting. Record your return first.";
    case "reverification-outstanding":
      return "Steps await a recheck after the idle gap.";
    case "steps-outstanding":
      return "Some steps are neither done nor skipped.";
    case "steps-stale":
      return "Some steps must be redone because an answer they depend on changed.";
    case "empty-note":
      return "Write the note first.";
    case "run-ended":
      return "This run has ended.";
    case "already-completed":
    case "not-pending":
    case "not-reopenable":
    case "not-awaiting-reverification":
      return "This step changed state. The screen now shows its current state.";
    case "stamp-not-later":
      return "The device clock could not stamp this action after the last one. Try again.";
    default:
      return `The action was refused (${error.code}).`;
  }
}

/** "10 to 14 mV", "at least 7.6 V", or "at most 62 mV": the content's own values. */
export function rangeText(range: ExpectedRange, unit: string): string {
  if (range.min !== undefined && range.max !== undefined) return `${String(range.min)} to ${String(range.max)} ${unit}`;
  if (range.min !== undefined) return `at least ${String(range.min)} ${unit}`;
  if (range.max !== undefined) return `at most ${String(range.max)} ${unit}`;
  return "";
}

const RANGE_ORIGIN = { manufacturer: "from the manufacturer's checklist", app: "a default this app chose" } as const;

/** A flag beside a value outside its expected range. The value is still recorded exactly as typed. */
export function rangeFlagText(direction: "below" | "above", range: ExpectedRange, unit: string): string {
  return `${direction === "below" ? "Below" : "Above"} the expected range: ${rangeText(range, unit)}, ${RANGE_ORIGIN[range.origin]}. Recorded as typed.`;
}
