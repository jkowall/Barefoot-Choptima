/**
 * The words that belong to the app itself: navigation, first run, Today, and the runner's own
 * controls, Cells, Settings, export and import. Words about a step, a timer, a cell, a reading, or
 * a range flag never live here: they come from the text pack (src/checklists) and the wording
 * modules (src/engine/cells/messages.ts, src/engine/rangeMessages.ts). The few lines here that
 * frame a recorded value (a count, a label) say nothing about what a value means for the unit.
 *
 * Rules every string follows (AGENTS.md): no verdict ("safe", "ready", "pass", "good", "all
 * clear"), no em or en dashes, and nothing that describes a planned feature as present.
 */
import { GAS_ENTRY_ERROR } from "../engine/gasMessages";
import type { ChecklistKind } from "../checklists/types";
import type { CommandError, RunConflict, RunEvent } from "../engine";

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
  maintenance: "Maintenance",
} as const;

/**
 * The version of the first-run notice below. It rises whenever the points change, and a settings
 * record that holds an acknowledgement of an older version shows the notice again.
 */
export const NOTICE_VERSION = 1;

export const FIRST_RUN = {
  title: "Read this first",
  intro: "Barefoot Choptima is a checklist for the Dive Rite O2ptima CM chest-mount rebreather. Before you use it, read and accept each point.",
  /** Shown above the points when a settings record exists but holds no acceptance of this notice. */
  againIntro: "Read and accept these points to continue. Your unit settings on this device are kept.",
  points: [
    "This app is unofficial. It is not affiliated with or endorsed by Dive Rite.",
    "It does not replace your training or the manufacturer's documentation.",
    "The manufacturer's current checklist and manual are authoritative. Every list links to the official document.",
    "The app records what you did and what you typed. It never says a unit is safe to dive.",
  ],
  accept: "I have read this and accept it",
  diverNameLabel: "Diver name",
  unitSerialLabel: "Unit serial",
  personalHint: "Optional. Printed on your build sheets. Kept on this device and in your own exports, and sent only if you sign in and start syncing.",
  serialHint: "Optional. Tells your runs apart from another unit's. Kept on this device and in your own exports, and sent only if you sign in and start syncing.",
  restoreTitle: "Restoring records?",
  restoreBody: "If you have a JSON export of this app, for example from another browser or device, you can import it here instead of setting up again.",
  setupTitle: "Your unit",
  setupIntro: "These choices are stored on this device. The app sends them nowhere unless you sign in and start syncing.",
  generationLabel: "Unit generation",
  generationHint: "The lists differ between generations. Choose the generation of your unit. New runs use it.",
  generationOptions: { gen1: "First generation", gen2: "Second generation" },
  pressureLabel: "Pressure unit",
  pressureHint: "Pressures you type are stored in this unit, exactly as typed. A run that already has a pressure in it keeps its unit. Stored values are never converted; charts convert only to plot mixed units on one axis.",
  finish: "Save and continue",
  back: "Back",
  required: "Choose one to continue.",
  storageNote: "Stored on this device only. Local storage is not a backup.",
  /** In place of the two lines above on a device that syncs already, with an account that held no settings. */
  setupIntroSyncs: "These choices are stored on this device and in the account it syncs with. Your name and pressure unit are used in the other Barefoot apps you sync too.",
  storageNoteSyncs: "Neither this device's storage nor the account is a backup.",
} as const;

export const GENERATION_SHORT = { gen1: "Gen 1", gen2: "Gen 2" } as const;

export const MAINTENANCE = {
  title: "Maintenance",
  remindersTitle: "Reminders",
  remindersEmpty: "No reminders yet. Add one for each job you want to track, with the interval you follow.",
  add: "Add a reminder",
  edit: "Edit",
  delete: "Delete",
  doneToday: "Done today",
  doneTodayFailed: "Not saved",
  lastDone: "Last done",
  never: "Not recorded",
  interval: "Interval",
  notice: "Shown on Today",
  noticeValue: (days: number) => (days === 0 ? "On the due date" : days === 1 ? "1 day before" : `${days.toString()} days before`),
  notes: "Notes",
  formAddTitle: "New reminder",
  formEditTitle: "Edit reminder",
  titleLabel: "Job",
  titleHint: "What you do, in your own words, for example the service your unit gets.",
  titleRequired: "Enter a name for the job.",
  countLabel: "Every",
  countHint: (min: number, max: number) => `A whole number from ${min.toString()} to ${max.toString()}.`,
  countRefused: (min: number, max: number) => `Enter a whole number from ${min.toString()} to ${max.toString()}.`,
  unitLabel: "Interval unit",
  units: { days: "Days", months: "Months" },
  lastDoneLabel: "Last done",
  lastDoneHint: "Optional. YYYY-MM-DD. Without it, no due date can be worked out.",
  lastDoneInvalid: "Enter a real date as YYYY-MM-DD, or leave it empty.",
  lastDoneAhead: "Enter a date no later than today.",
  noticeLabel: "Show on Today, days before",
  noticeHint: (max: number) => `A whole number from 0 to ${max.toString()}. 0 shows it from the due date.`,
  noticeRefused: (max: number) => `Enter a whole number from 0 to ${max.toString()}.`,
  notesLabel: "Notes",
  save: "Save reminder",
  cancel: "Cancel",
  changedElsewhere: "This reminder was changed in another tab, on another device, or by an import, and that newer version is kept. It is shown in the list below. Select Cancel, then select Edit on the reminder to change it again.",
  deletedElsewhere: "This reminder was deleted in another tab or on another device, so these changes cannot be saved. Select Cancel to close the form. To keep the job, select Add a reminder and enter it again.",
  deleteTitle: "Delete this reminder?",
  deleteBody: (title: string) => `"${title}" is removed from this device. This cannot be undone.`,
  deleteConfirm: "Delete reminder",
  orderTitle: "Cell order reminders",
  orderLabel: "Order lead time",
  orderHint: (min: number, max: number) => `Days before a cell's expiry date, a whole number from ${min.toString()} to ${max.toString()}.`,
  orderRefused: (min: number, max: number) => `Enter a whole number from ${min.toString()} to ${max.toString()}.`,
  orderOff: "Off: no cell is listed for ordering.",
  orderCurrent: (days: number) => `Now ${days === 1 ? "1 day" : `${days.toString()} days`}.`,
  orderTurnOff: "Turn off",
  calendarTitle: "Add to calendar",
  calendarIntro: "A calendar file with each reminder's next due date, each cell's expiry date, and, when a lead time is set, each cell's order-by date. It is made on this device and opened by your calendar app.",
  calendarSnapshot: "The calendar file holds the dates as of the day you download it. After you change a reminder or a cell, select Download calendar file again. Your calendar keeps events from an earlier download, such as one for a reminder you deleted, so delete those in your calendar app.",
  calendarButton: "Download calendar file",
  calendarEmpty: "Nothing has a date yet: no reminder has a last-done date, and no cell in service or spare has an expiry date.",
  /** While something about the cells is missing here. */
  calendarEmptyHere: "Nothing here has a date yet: no reminder has a last-done date, and no cell in service or spare on this device has an expiry date.",
  calendarName: "Barefoot Choptima",
  dueTitle: "Maintenance due",
  dueNone: "No reminder is due or coming up, and no cell is inside your order lead time.",
  /** While something about the cells is missing here, or one has no dates, so nothing is said of them. */
  dueNoReminder: "No reminder is due or coming up.",
  dueOpen: "Maintenance",
  cellLine: (serial: string) => `Cell ${serial}`,
} as const;

export const APPEARANCE = {
  /** The settings that the three Barefoot apps share. */
  title: "Global settings",
  /** Above them, on a device that syncs, and on one that does not. */
  shared: "These apply to every Barefoot app you sync, on all your devices. The newest change wins.",
  notShared: "These apply to this device. Once you sign in and start syncing, they are the same in every Barefoot app you sync.",
  nameNotShared: "This name is only on this device. Save it to use it in every Barefoot app you sync.",
  apart: "Only on this device",
  apartHint: "Keeps this device's theme to itself, for example Sunlight on deck. Turn it off to use the shared theme again.",
  themeLabel: "Theme",
  themeHint: "Sunlight is a high-contrast light theme for bright daylight. Match device follows your device's light or dark setting, using Sunlight for light. Colors keep the same meaning in every theme.",
  themes: { dark: "Dark", "light-hc": "Sunlight", system: "Match device" },
} as const;

/** The menu under the diver's initials. */
export const MENU = {
  title: "Menu",
  /** The button's name for a screen reader. */
  open: (name: string | undefined, attention: boolean) => `Menu${name === undefined ? "" : `, ${name}`}${attention ? ". Syncing needs a look" : ""}`,
  close: "Close the menu",
  addName: "Add your name",
  account: "Account and sync",
  signIn: "Sign in and sync",
  notSyncing: "This device is not syncing",
  syncing: "Syncing now",
  synced: (when: string) => `Last synced ${when}`,
  issues: "Some records are not synced",
  guide: "User guide",
} as const;

/** The stage: the picture of the unit that leads each screen. */
export const STAGE = {
  /** Said wherever a picture of the unit is shown (AGENTS.md). */
  illustration: "Illustration only",
  wholeUnit: "Whole unit",
  unitParts: "The unit in parts",
  oneCell: "Oxygen cell",
  loadEac: "EAC and canister",
  loadSorb: "Canister with sorb",
  borePlugEac: "Bore plug, EAC",
  borePlugSorb: "Bore plug, sorb",
  explore: "Explore in 3D",
  coverAndCylinder: "Rear cover & oxygen cylinder",
  enlarge3d: "Enlarge 3D",
  shrink3d: "Shrink 3D",
  /** Which scrubber the model shows, and why that one. */
  mediaFrom: {
    run: (media: string) => `${media}, as recorded in this checklist.`,
    build: (media: string) => `${media}, as you last recorded it.`,
    rig: (media: string) => `${media}, as in your rig setup.`,
  },
  offboard: "Offboard oxygen selected. The onboard bottle and regulator are hidden.",
} as const;

/** The lists of a diving day, in order, on Today. */
export const DAY = {
  label: "Dive day",
  afterDive: "After dive",
  endOfDay: "End of day",
  /** A list finished today shows its time instead. */
  next: "Next",
  inProgress: "In progress",
  notYet: "Not yet",
  done: "Done",
} as const;

/**
 * What the app calls each list. The first two are the diver's own words, not the manual's (owner's
 * decision, 22 December 2026). The content keeps the manual's titles, so no list changes version, and
 * a run made before the change reads by the same name as one made after it.
 */
export const LIST_NAMES: Readonly<Record<ChecklistKind, string>> = {
  assembly: "Build",
  survival: "Quick check",
  preflight: "Preflight",
  postDive: "Post Dive",
};

/** Small print under a list's name where the manual calls it something else, so the two can be matched. */
export const MANUAL_NAMES: Readonly<Partial<Record<ChecklistKind, string>>> = {
  assembly: "Assembly in Dive Rite's manual",
  survival: "Survival in Dive Rite's manual",
};

export const TODAY = {
  title: "Today",
  inProgress: "In progress",
  continue: "Continue",
  atStep: "Next",
  noPending: "Every step is done or skipped. Finish the list to record it.",
  idle: "Idle",
  started: "Started",
  suggestedTitle: "Suggested next",
  start: (title: string) => `Start ${title}`,
  anotherList: "Choose another list",
  sinceLast: (list: string) => `since your last ${list}`,
  buildAhead: "Your last Build or Quick check is dated later than now",
  noBuildYet: "No Build or Quick check recorded yet",
  /** After the number of steps done, set large: "12 of 30 steps done or skipped". */
  stepsDone: (total: number) => `of ${String(total)} steps done or skipped`,
  moreDue: (count: number) => `and ${String(count)} more`,
  buildTitle: "Last Build or Quick check",
  buildNone: "No Build or Quick check is recorded on this device.",
  buildCompleted: "Completed",
  prebreathe: "Prebreathe step",
  ago: (text: string) => `${text} ago`,
  buildOrder: "The clocks of two devices do not agree on which Build or Quick check came last. The app goes by the older one.",
  /** The same, when the one it goes by is dated later than now: the lines beside it say what to do. */
  buildOrderAhead: "The clocks of two devices do not agree on which Build or Quick check came last. The app goes by the one dated later than now.",
  staleTitle: "The last Build or Quick check is older than the age limit in your settings",
  staleBody: (age: string, limit: string) => `It was completed ${age} ago. Your setting is ${limit}. This limit is an app setting you choose: the manufacturer's manuals and checklists state no validity window.`,
  aheadAge: "Later than now",
  aheadTitle: "The last Build or Quick check is dated later than now",
  aheadBody: "The clock of the device it was finished on was wrong then, or this device's clock is wrong now, so the app cannot tell how old it is. Check the date and time on this device. If they are right, run a Build or Quick check before the next Preflight.",
  dueTitle: "Cells due",
  dueNone: "No cell in service or spare is expired, within 60 days of expiry, marked suspect, or missing its dates.",
  /** While a spare has no dates: nothing is said of when that one expires. */
  dueNoneUndated: (count: number) => `No cell in service or spare with a date is expired or within 60 days of expiry, and none is marked suspect. ${count === 1 ? "1 spare has" : `${String(count)} spares have`} no dates.`,
  dueNoCells: "No cells are registered on this device. The lists record readings by position without them.",
  /** One line while the device holds records and does not sync, the app is not installed, and storage is not persistent. */
  storageLine: "Your records are kept only in this browser, and the browser can remove them.",
  storageLink: "Keeping your records",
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
  "no-build": "No Build or Quick check is recorded on this device.",
  "build-stale": "The last Build or Quick check is older than the age limit in your settings.",
  "build-ahead": "The last Build or Quick check is dated later than now, so the app cannot tell how old it is. Check the date and time on this device. If they are right, run a Build before the next Preflight, or a Quick check if thoroughly familiar with the unit and actively diving it.",
  "order-unknown": "A Post Dive from another device may be from after the last Build or Quick check, because the clocks of the two devices do not agree. Run a Build before the next Preflight, or a Quick check if thoroughly familiar with the unit and actively diving it.",
  "build-unresolved": "The latest finished Build or Quick check does not count, because there is a problem with its records. Before the next Preflight, run a Build again, or a Quick check if thoroughly familiar with the unit and actively diving it.",
  "after-build": "A Build or Quick check was finished. Preflight comes before every water entry.",
  "after-preflight": "A Preflight run was finished. After the dive, run the after-dive items. A new diving day starts with a Build, or a Quick check for divers thoroughly familiar with the unit and actively diving it, followed by Preflight before every entry.",
  "after-dive": "The after-dive run was finished. Before the next dive, run a Quick check (for divers thoroughly familiar with the unit and actively diving it) or a Build, and then Preflight before entry. Once the day's diving is over, run the end-of-day items.",
  "after-dive-stale": "The after-dive run was finished. The last Build or Quick check is older than the age limit in your settings, so a Build (or a Quick check if thoroughly familiar with the unit and actively diving it) and Preflight come before the next entry. Once the day's diving is over, the end-of-day items close the day.",
  "after-dive-ahead": "The after-dive run was finished. The last Build or Quick check is dated later than now, so the app cannot tell how old it is. Check the date and time on this device. A Build (or a Quick check if thoroughly familiar with the unit and actively diving it) and Preflight come before the next entry. Once the day's diving is over, the end-of-day items close the day.",
  "after-dive-no-build": "The after-dive run was finished. No finished Build or Quick check of this unit counts on this device, so a Build (or a Quick check if thoroughly familiar with the unit and actively diving it) and Preflight come before the next entry. Once the day's diving is over, the end-of-day items close the day.",
  "after-day": "The end-of-day run was finished. The next diving day starts with a Build (or a Quick check if thoroughly familiar with the unit and actively diving it) and Preflight before every entry.",
} as const;

export const ACKNOWLEDGE = {
  expiredTitle: "Start with an expired cell?",
  expiredBody: "A cell in service has reached its expiry date. The manufacturer's manual states that expired cells are replaced before diving. Starting records this acknowledgement in the run, with the time and the cell; acknowledging does not replace the cell.",
  staleTitle: "Start Preflight with no recent Build or Quick check?",
  staleNone: "No Build or Quick check is recorded on this device.",
  staleOld: (age: string, limit: string) => `The last Build or Quick check was completed ${age} ago. The age limit in your settings is ${limit}.`,
  staleAhead: "The last Build or Quick check is dated later than now, so the app cannot tell how old it is. Check the date and time on this device.",
  staleBody: "Starting records this acknowledgement in the run, with the time.",
  confirm: "Record the acknowledgement and start",
} as const;

export const RUNNER = {
  allSteps: "All steps",
  backToStep: "Back to the step",
  /** To the step before the one on screen. `backTo` finishes the button's name for a screen reader. */
  back: "Back",
  backTo: (label: string) => `to ${label}`,
  nextStep: "Next step",
  progress: (done: number, total: number) => `${done} of ${total} done or skipped`,
  /** Beside a section's name in the list of steps. */
  sectionCount: (done: number, total: number) => `${done} of ${total}`,
  complete: (number: number | null) => (number === null ? "Complete this step" : `Complete step ${number}`),
  completeAgain: (number: number | null) => (number === null ? "Complete this step again" : `Complete step ${number} again`),
  /** Rule 8.7: a step held back by a pending earlier step of the redo takes no values until that step is done. */
  heldEntry: (label: string) => `${label.charAt(0).toUpperCase()}${label.slice(1)} comes before this step and is still pending. Do it first, then enter what this step asks for.`,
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
  /** Rule 7.5: a timer whose start this device read from another device's clock. */
  timerElsewhereTitle: "This timer was started on another device",
  timerElsewhereBody: "This device cannot tell how long it has run, so none of its time counts toward the minimum here. Restart it on this device to time the minimum, or finish early with a reason, which the run log records.",
  /** The same while this device's own id could not be read, so no timer can be shown to be its own. */
  timerDeviceUnknownTitle: "This device could not check that it started this timer",
  timerDeviceUnknownBody: "It cannot tell how long the timer has run, so none of its time counts toward the minimum. Restart it to time the minimum, or finish early with a reason, which the run log records.",
  timerElsewhereBlocked: "Restart the timer on this device, or finish early with a reason.",
  overrideElsewhere: (minimum: string) => `The minimum is ${minimum}. This device cannot tell how long the timer has run. Finishing now writes an override, with your reason, to the run log.`,
  /** Rule 7.6: a recorded timer whose start and end this run's records do not show on one clock. */
  timerUnmeasuredTitle: "How long this timer ran is not known",
  timerUnmeasuredBody: (minimum: string) => `The records do not show its start and its end on one device's clock, so the time between them is not a measurement. The minimum is ${minimum}.`,
  timerOverrideReason: "Override reason",
  timerWaiting: "Available when the minimum is reached. To finish before it, use Finish early.",
  timerNotStarted: "Start the timer to begin this step.",
  missingValues: (labels: string) => `Type a value for ${labels} to complete this step.`,
  invalidNumber: "Type the number as the display shows it: digits, with at most one decimal point or comma.",
  noLongerApplies: "No longer applies",
  recordedTitle: "Recorded",
  noValues: "No values to record at this step.",
  skipTitle: (label: string) => `Skip ${label}`,
  skipDescription: "The step is marked skipped. The reason is saved in the run record exactly as written.",
  skipConfirm: "Record the skip",
  reopenTitle: (label: string) => `Reopen ${label}`,
  reopenDescription: "The step returns to pending. Its earlier completion stays in the run log. A reason is optional.",
  reopenConfirm: "Reopen the step",
  /**
   * Added to the reopen dialog when the engine reopens other steps with this one. `labels` names the
   * other steps of the sequence, "step 13 and step 15", or is empty. `laterCount` is how many steps
   * after the sequence come back too, and `laterFrom` the label of the first of them, "step 16".
   */
  reopenAlso: (labels: string, laterCount = 0, laterFrom = "") => {
    if (laterCount === 0) return `Reopening this step also returns ${labels} to pending.`;
    const steps = laterCount === 1 ? `1 later step, ${laterFrom}` : `${String(laterCount)} later steps from ${laterFrom} on`;
    if (labels !== "") return `Reopening this step also returns ${labels} to pending, along with ${steps}.`;
    return `Reopening this step also returns ${steps}${laterCount === 1 ? "," : ""} to pending.`;
  },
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
  deletedTitle: "This run was deleted",
  deletedBody: "It was deleted in another tab or on another device while it was open here. Nothing more can be recorded in it.",
  addedNotePrefix: "Added",
  stepsLabel: "Steps",
  officialNumberMissing: "Unnumbered",
  timerReachedAnnouncement: (label: string) => `${label}: minimum reached.`,
  working: "Saving",
  marked: "Marked",
  notMarked: "Not marked",
  sectionLabel: "Section",
  /** Above the first step of a build, and at the top of its list of steps: the Today lines for cells in service. */
  dueTitle: "Cells in service that are due",
} as const;

export const RESUME = {
  title: "This run sat idle",
  /** In place of the title and the time when no clock can tell how long the run sat (engine.md 8.1). */
  titleUnknown: "How long this run sat is not known",
  gapUnknown: "Not known",
  unknownBody: "Its last entry was made on another device, or this device's clock has been changed since. How long the run sat cannot be told, so this counts as a gap.",
  gapLabel: "Sat idle",
  awaitingLabel: "Steps to recheck",
  body: "Record your return before continuing the run, or abandon the run. Before the run continues, each listed step that allows confirmation is confirmed again or reopened, and any step that must be redone (including listed timed steps and the Quick check's oxygen flush and calibration) is reopened and run again.",
  record: "Record the return",
  recheckTitle: "Recheck before you continue",
  recheckBody: "For each untimed step that allows confirmation, confirm it again or reopen it to redo it. A listed timed step (or a step that requires redoing its readings) is never confirmed: reopen it and run it again. Confirming an untimed step records a confirmation only; earlier recorded values stay as they were.",
  /** The one action for a step with a timer after a gap: it is never confirmed. `label` is "step 25" or "item 4". */
  reopenToRunAgain: (label: string) => `Reopen ${label} to run it again`,
  heldAt: "Held at",
  confirm: (label: string) => `Confirm ${label} again`,
  recheckNow: "Recheck now",
  noneAwaiting: "No step needs a recheck. Record the return to continue.",
  /** Under the recheck body: whose rule a recheck after a gap is. */
  recheckOrigin: "Rechecks after a gap are this app's addition. The manufacturer's lists have no such step.",
} as const;

/** Rule 7.6: in place of how long a timer ran, on the summary and on the build sheet. */
const unmeasuredTimer = (minimum: string) => `Time run not known: the records do not show its start and its end on one device's clock. Minimum ${minimum}`;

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
  /** For an unresolved run (rule 5.17), above any flags and in place of the line that there are none. */
  flagsUnresolved: "There is a problem with this run's records, so this list may not hold every value outside its expected range.",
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
  /** Rule 5.17: the heading of a finished or abandoned run whose merged records clash. */
  clashTitle: (title: string) => `${title}: records clash`,
  /** The same for a run whose merged records could not be checked. */
  uncheckedTitle: (title: string) => `${title}: records not checked`,
  /** The same for a run whose records are incomplete. */
  incompleteTitle: (title: string) => `${title}: records incomplete`,
  unmeasuredTitle: "Timers with no measured time",
  cellCheckUnresolved: "No result is given, because there is a problem with this run's records. The readings stay on the steps that recorded them.",
  cellCheckTitle: "Cell check",
  thresholdsTitle: "Thresholds this run recorded",
  thresholdBetween: "Between cells",
  thresholdAbsolute: "Against the expected ratio",
  thresholdDefault: "default",
  thresholdDiffers: (value: string) => `differs from the default ${value}`,
  next: "Suggested next",
  officialDocument: "Official document",
  backToday: "Go to Today",
  openSteps: "Merged records left steps open in this run. They are listed in the overview.",
  acknowledgementKinds: { "expired-cell": "Started with an expired cell", "stale-build": "Started with no recent Build or Quick check" },
  ackUnsureTitle: "Started without knowing which Build or Quick check was last",
  ackPosition: (position: string) => `Position ${position}`,
  ackSerial: (serial: string) => `serial ${serial}`,
  ackExpired: (date: string) => `expired on ${date}`,
  ackNoBuild: (setting: string) => `No Build or Quick check was recorded on this device. The age limit in Settings was ${setting}.`,
  ackOldBuild: (age: string, setting: string) => `The last Build or Quick check had been completed ${age} before. The age limit in Settings was ${setting}.`,
  ackBuildAhead: (setting: string) => `The last Build or Quick check was dated later than this device's clock, so its age was not known. The age limit in Settings was ${setting}.`,
  /** The same two, when another build may have been the last one. */
  ackOlderBuild: (age: string, setting: string) => `The clocks of two devices did not agree on which Build or Quick check came last. The older one had been completed ${age} before. The age limit in Settings was ${setting}.`,
  ackOneAhead: (setting: string) => `The clocks of two devices did not agree on which Build or Quick check came last. One was dated later than this device's clock, so its age was not known. The age limit in Settings was ${setting}.`,
  ackUnreadable: "The details of this acknowledgement could not be read.",
  ranOf: (ran: string, minimum: string) => `Ran ${ran} of the ${minimum} minimum`,
  ranUnmeasured: unmeasuredTimer,
  stepsDisclosure: (count: number) => `All ${String(count)} steps`,
  recordTitle: "The record",
  outOfRange: "Out of range",
} as const;

export const STATUS = {
  /** The legend's one neutral name for the flag marker; each point's own words come from the wording modules. */
  flagLegend: "Flagged reading",
  intro: "What your records show over time. Tables and labels keep each value as typed; pressure charts convert mixed units only to place points on one axis.",
  /** Runs left out of every figure on this screen: rule 5.17, or a list this app does not hold. */
  unresolvedLeftOut: (count: number) => `${String(count)} ${count === 1 ? "run is" : "runs are"} left out here`,
  unresolvedLeftOutBody: (count: number) => `The app cannot use ${count === 1 ? "its" : "their"} records, so a newer reading may be missing below. Open ${count === 1 ? "it" : "one"} to see why.`,
  openRun: (list: string, when: string) => `Open ${list}, ${when}`,
  openHistory: "Open History",
  newerUnresolved: "A reading that may be newer is in a run that is left out, so this may not be the latest.",
  newerUnresolvedBuild: "The app cannot use the records of a Build that may be newer, so it is not shown here. It is in History.",
  rangeLabel: "Showing",
  rangeHint: "Runs started in this period.",
  ranges: { "30d": "30 days", "90d": "90 days", "1y": "1 year", all: "All" },
  cellsTitle: "Cells",
  position: (position: string) => `Position ${position}`,
  noCellAtPosition: "No cell registered",
  inServiceFor: "In service for",
  inServiceDays: (days: number) => `${String(days)} ${days === 1 ? "day" : "days"}`,
  lessThanADay: "Less than a day",
  latestAir: "Latest air",
  latestOxygen: "Latest oxygen",
  noReading: "None recorded",
  expiry: "Expiry",
  airChart: "Air readings",
  oxygenChart: "Oxygen readings",
  ratioChart: "Oxygen-to-air ratio",
  measureLabel: "Chart",
  measures: { oxygen: "Oxygen", air: "Air", ratio: "Ratio" },
  millivolts: "Millivolts (mV)",
  ratioAxis: "Ratio",
  /** The ratio chart's reference line, drawn for 100% oxygen. `percent` is "100%". */
  expectedRatio: (value: string, percent: string) => `Expected ratio ${value} for ${percent} oxygen`,
  band: (percent: string) => `Plus or minus ${percent}`,
  positionLine: (position: string) => `Position ${position}`,
  moreLines: (count: number) => `The charts show the four cells or positions read most recently. ${String(count)} more ${count === 1 ? "has" : "have"} readings in this period; each registered cell's page holds the readings recorded under it on this device.`,
  cellsEmpty: "Cell readings appear here once a Build or Quick check records them.",
  everyCellTitle: "Every cell",
  everyCellNote: "Each registered cell, retired ones included, opens to the readings recorded for it on this device as a chart and a table.",
  noCells: "No cells are registered. The charts follow each position.",
  /** The line of a cell whose details are not here, by its position, or as a spare or a retired cell. */
  unnamedLine: (where: string) => (where === "spare" ? "Spare, details missing" : where === "retired" ? "Retired cell, details missing" : `Cell at position ${where}, details missing`),
  /** Where the list under the open chart leads. */
  viewsLabel: "What Status shows",
  showing: "Showing",
  positionsTitle: "Cells by position",
  inServiceCount: (count: number) => `${String(count)} in service`,
  unitTitle: "Unit",
  batteriesTitle: "Batteries",
  externalChart: "External battery",
  internalChart: "Internal battery",
  volts: "Volts (V)",
  minimumLine: (value: string) => `Minimum ${value} V`,
  batteryEmpty: "Battery voltages appear here once a Build, Quick check, or Post Dive records them.",
  gasTitle: "Gas",
  cylinderChart: "Oxygen cylinder pressure",
  atBuild: "At the Build",
  afterDive: "After the dive",
  leakChart: "Leak-down test",
  leakStart: "Start",
  leakEnd: "End",
  pressureAxis: (unit: string) => `Pressure (${unit})`,
  pressureEmpty: "Pressures appear here once a Build or Post Dive records them.",
  leakEmpty: "Leak-down pressures appear here once a Build records them.",
  mixChart: "Analyzed mixes",
  bailoutChart: "Analyzed bailout",
  percentAxis: "Percent (%)",
  oxygenO2: "Oxygen, O2",
  diluentO2: "Diluent, O2",
  diluentHe: "Diluent, He",
  bailoutO2: "Bailout, O2",
  bailoutHe: "Bailout, He",
  mixEmpty: "Analyzed mixes appear here once a Build records them.",
  scrubberTitle: "Scrubber",
  scrubberNone: "The scrubber appears here once a Build is completed.",
  scrubberBuild: "Latest Build",
  scrubberKind: "Scrubber",
  scrubberSorb: "Sorb",
  scrubberCondition: "Condition",
  scrubberMinutes: "Minutes entered",
  notRecorded: "Not recorded",
  diveTimeSince: "Dive time recorded since latest Build",
  diveTimeUnresolved: "Some dive time since this Build is in a run whose records the app cannot use, so this total leaves it out. The run is in History.",
  diveTimePartial: "Not the full total",
  diveTimeOrder: "The clocks of two devices do not agree, so some of this dive time may be from before the Build. It is counted.",
  readingOrder: "The clocks of two devices do not agree, so another device may have a later reading than these.",
  clocksDisagree: "The clocks of two devices do not agree, so what is shown here as the latest may not be. Check the date and time on each device, and compare the runs in History.",
  diveCount: (count: number) => `${String(count)} ${count === 1 ? "dive" : "dives"}`,
  activityTitle: "Activity",
  completedRuns: "Completed",
  dives: "Dives logged",
  diveTime: "Dive time logged",
  sinceBuild: "Since the last Build",
  noBuild: "No Build completed",
  recentBuilds: "Recent Builds",
  noBuilds: "Completed Builds appear here with their counts.",
  columnList: "List",
  columnWhen: "Started",
  columnSkipped: "Skipped",
  columnEarly: "Timers finished early",
  columnFlags: "Out of range",
} as const;

export const HISTORY = {
  note: "Every run kept on this device, newest first.",
  openNote: "Runs made with a list version this app holds open as a build sheet.",
  today: "Today",
  emptyTitle: "No runs yet",
  empty: "Runs appear here once you start a list from Today.",
  /** After a run's status, and only when not zero. */
  place: (done: number, total: number) => `${String(done)} of ${String(total)}`,
  skipped: (count: number) => `${String(count)} skipped`,
  overrides: (count: number) => `${String(count)} ${count === 1 ? "timer" : "timers"} finished early`,
  flags: (count: number) => `${String(count)} ${count === 1 ? "flag" : "flags"}`,
  status: { active: "In progress", completed: "Completed", abandoned: "Abandoned" },
  openSteps: "Finished with open steps",
  /** In place of the counts, for a run whose records clash, are incomplete, or could not be checked. */
  countsUnresolved: "No counts given",
  /** Rule 5.17: a run whose merged records clash. */
  clash: "Records clash",
  /** Rule 5.17: a run merged from more than one device whose list version this build does not hold. */
  unchecked: "Records not checked",
  /** Rule 5.17: a run one device recorded whose entries do not follow from each other. */
  incomplete: "Records incomplete",
  /** In place of the counts, for a run whose list this app does not hold. */
  olderVersion: "From an older version of the app",
  newerVersion: "From a newer version of the app",
  /** The same in the unit report's cell check column. */
  notShown: "Cannot be shown",
} as const;

/**
 * Rule 5.17: a run whose records, merged from more than one device, do not fit together. It is a
 * caution, never a verdict, and it never counts as a finished list. Drafts for the owner's proofread.
 */
export const CONFLICT = {
  title: "More than one device recorded this run separately",
  body: "At least one of them did not have the other's entries, so they do not fit together. This run does not count as a finished list. Start the list again to get one that counts.",
  runnerBody: "At least one of them did not have the other's entries, so they do not fit together. This run cannot be finished. Abandon it and start the list again.",
  uncheckedTitle: "This run is from an older version of the app",
  unchecked: "The list has changed since, so the app cannot check this run or show its steps, and it does not count as a finished list. What you recorded is kept on this device and in your exports.",
  incompleteTitle: "Some of this run's records are missing",
  incomplete: "They are missing or damaged on this device, for example because an imported file held only part of the run. This run does not count as a finished list. Import a file that holds all of it, or start the list again.",
  runnerIncomplete: "They are missing or damaged on this device, for example because an imported file held only part of the run. This run cannot be finished. Import a file that holds all of it, or abandon it and start the list again.",
  openSteps: "The run was finished, and steps in it are still open.",
  listTitle: "What does not fit",
  /** Beside each entry listed: whether the run's state holds it. */
  notApplied: "Not applied to this run",
  applied: "Applied to this run",
  replaced: "Replaced by the entry above",
  kept: "The one kept",
  recordedAt: "Recorded",
  step: "Step",
  entry: "Entry",
  timer: "Timer",
  timerSpan: (from: string, to: string) => `${from} to ${to}`,
  overrideReason: "Reason for finishing early",
  reason: "Reason",
  note: "Note",
  thresholds: "Cell check thresholds",
  thresholdPair: (between: string, absolute: string) => `${between} between cells, ${absolute} against the expected ratio`,
  /** What an entry was, by its event type. */
  entries: {
    "run.started": "Run started",
    "step.completed": "Step completed",
    "step.reopened": "Step reopened",
    "step.skipped": "Step skipped",
    "step.reverified": "Step confirmed again after a gap",
    "timer.started": "Timer started",
    "timer.cancelled": "Timer stopped",
    "run.resumed": "Run resumed after a gap",
    "acknowledgement.recorded": "Acknowledgement",
    "note.added": "Note",
    "run.linked": "Records linked for your other devices",
    "run.completed": "Run finished",
    "run.abandoned": "Run abandoned",
  } as Readonly<Record<RunEvent["type"], string>>,
  /** What does not fit about an entry, for each clash rule 5.17 lists. */
  unseen: (count: number) => `This entry was made on a device that had not received ${count === 1 ? "an earlier entry" : `${String(count)} earlier entries`} of this run.`,
  missing: (count: number) => `This entry's device held ${count === 1 ? "an entry" : `${String(count)} entries`} of this run that ${count === 1 ? "is" : "are"} not here.`,
  chainCut: "This entry lists the run's records together with another one that is not here.",
  startDiffers: "The run's start does not match its list: it names another kind of list or another generation, or only part of a list that is done whole.",
  unstated: "This entry does not say which entries came before it, though earlier ones from the same device do. Part of it is lost.",
  doesNotFollow: "This entry does not follow from the ones before it.",
  resetIncomplete: "This reopening of the calibration steps did not take along the steps below, which must be done again after it.",
  /** The steps such a reopening left out. */
  steps: "Steps",
  /** On Today's card and in the runner, for a run in progress that is unresolved. */
  activeNote: "There is a problem with its records, so it cannot be finished.",
  activeOpen: "Open",
  /** On Today, when the latest finished run is unresolved. */
  todayIncompleteTitle: "The latest finished run does not count",
  todayIncompleteBody: (title: string, when: string) => `${title}, finished ${when}: some of its records are missing or damaged on this device. Import a file that holds all of it, or start the list again.`,
  todayTitle: "The latest finished run does not count",
  todayUncheckedTitle: "The latest finished run does not count",
  todayUncheckedBody: (title: string, when: string) => `${title}, finished ${when}: it is from an older version of the app, and the list has changed since. Start the list again to get one that counts.`,
  todayBody: (title: string, when: string) => `${title}, finished ${when}: more than one device recorded it separately, and their entries do not fit together. Start the list again to get one that counts.`,
} as const;

/** A run whose list this app does not hold: an older one it no longer has, or one from a newer version. */
export const UNHELD = {
  olderTitle: "This run is from an older version of the app",
  olderBody: "The list has changed since, so you cannot go on with this run. Abandon it, then start the list again from Today. What you recorded is kept on this device and in your exports.",
  olderEndedBody: "The list has changed since, so its steps cannot be shown here. What you recorded is kept on this device and in your exports.",
  newerTitle: "This run is from a newer version of the app",
  newerBody: "Update the app to open this run. On the web, close every tab of the app and open it again. What was recorded is kept on this device.",
  /** On Today's card, for one in progress. */
  activeOlder: "It is from an older version of the app, so it cannot be finished.",
  activeNewer: "It is from a newer version of the app. Update this one to go on with it.",
  toHistory: "Open it in History",
} as const;

/** One line for each clash rule 5.17 lists. */
export function conflictText(conflict: RunConflict): string {
  switch (conflict.kind) {
    case "anomaly":
      return SUMMARY.anomalyWords[conflict.reason];
    case "unseen":
      return CONFLICT.unseen(conflict.unseenIds.length);
    case "missing":
      return CONFLICT.missing(conflict.missingIds.length);
    case "chain-cut":
      return CONFLICT.chainCut;
    case "unstated":
      return CONFLICT.unstated;
    case "start-differs":
      return CONFLICT.startDiffers;
    case "reset-incomplete":
      return CONFLICT.resetIncomplete;
    case "refused":
    case "differs":
      return CONFLICT.doesNotFollow;
  }
}

/** Sync, wherever a screen shows it. A draft for the owner's proofread (documentation/sync.md section 7). */
export const SYNC = {
  title: "Sync",
  /** Beside the sign-in buttons, once the server takes records. */
  signInNote: "Signing in by itself copies nothing. Once signed in, you choose whether to sync this device.",
  accountHolds: "Once you start syncing in an app, the account also holds copies of that app's records. Your name, theme, and units are shared between the apps you sync.",
  offer: "Syncing copies this device's runs, readings, cells, reminders, and settings, your name and the unit serial included, to your account on the server, and brings the account's records to this device. Your name, theme, and pressure unit are shared with your other Barefoot apps. The Diver, Location, and Buddy fields of a run stay on this device.",
  offerDeletes: "Sync is not a backup. A run, a cell, or a reminder deleted on one device is deleted on every device that syncs, and on the server.",
  start: "Start syncing this device",
  otherTitle: "This device last synced with another account",
  otherBody: "Nothing syncs until you choose. Sign out and sign in to the other account to go on with it, or add this device's records to this account.",
  otherAdd: "Add this device's records to this account",
  otherConfirmTitle: "Add this device's records to this account?",
  otherConfirmBody: [
    "Every record on this device, those that came from the other account included, is copied to the account you are signed in to now, and its records come to this device.",
    "This device then syncs with this account only. The other account keeps what it has.",
  ],
  otherConfirm: "Add them",
  /** The device still syncs with the other account after the diver chose to add its records here. */
  otherFailed: "This device is not set to sync with this account. Try again, and check your connection if this keeps happening.",
  running: "Syncing now.",
  lastSynced: "Last synced",
  neverFinished: "The first sync has not finished",
  waiting: "Waiting to be sent",
  now: "Sync now",
  automatic: "This device syncs by itself while the app is open. You don't need to press anything.",
  lastNote: "This device has everything the server had then. A device that has not synced since you last used it may still have records that are missing here, and they can change a run.",
  signOutNote: "Signing out stops syncing on this device. Its records stay here, and what you record waits until you sign in again.",
  /** How the last sync ended, when it did not finish. */
  outcomes: {
    offline: "The server did not answer. Your records stay on this device, and the app tries again by itself.",
    server: "Syncing failed because of a problem on the server. Your records here are unchanged, and the app tries again by itself.",
    "rate-limited": "The server asked for a pause. The app tries again by itself.",
    storage: "This browser could not save what the server sent. The app tries again by itself. If it keeps happening, free some space on this device.",
    failed: "Syncing stopped because of a problem in this browser. Your records on this device are unchanged, and the app tries again by itself.",
    "account-changed": "Another tab signed in to a different account, so syncing stopped. Nothing was sent to that account.",
    full: "Your account does not have room for all the Choptima records waiting here, so what you record here is not reaching your other devices. It stays on this device, and their records still come here. To make room, delete runs you no longer need. That deletes them on every device that syncs, so export a file first if you want to keep them.",
    off: "Syncing is switched off on the server for now. Your records stay on this device.",
    "signed-out": "Syncing is paused, because this browser is signed out. What you record waits on this device until you sign in again.",
    "other-account": "Syncing is paused, because this browser is signed in to another account than the one this device last synced with.",
    "stamp-reused": "Syncing has stopped because of a fault in the app. Your records here are unchanged. Export them, then report the issue from this screen.",
  },
  /** On Today, one line that leads to Account in Settings. */
  todayPausedTitle: "Syncing is paused",
  todayFullTitle: "Your account is full",
  todayStoppedTitle: "Syncing has stopped",
  todayIssues: "Some records are not synced. Changes from your other devices may be missing here, or changes from this one may be missing there.",
  toAccount: "Open Account in Settings",
  /** In Settings, in place of the lines that say this browser holds the only copy. */
  copies: "This device syncs, so the server has copies of what has synced. Unfinished entries, and the Diver, Location, and Buddy fields of your runs, are only in this browser. Deleting a record deletes every synced copy too, so export a file if you want a copy of your own.",
  storageStatement: "The browser's storage is not a backup. Clearing site data, or uninstalling the app on platforms that clear its storage, removes the records stored here.",
  /** On Today, for a run in progress that this device may hold only part of. */
  activeHold: "Some of its records from another device are missing here, so you cannot go on with it yet.",
  heldTitle: "Some changes from your other devices are missing here",
  heldBody: "The app could not use them, so what you see here may be out of date.",
  held: {
    newer: (count: number) => `${changes(count)} from a newer version of the app. Update the app on this device.`,
    ahead: (count: number) => `${changes(count)} dated more than a day in the future. Check the date and time on this device and on the others.`,
    far: (count: number) => `${changes(count)} dated years in the future. The app cannot use ${count === 1 ? "it" : "them"}. Check the date and time on this device and on the one that recorded ${count === 1 ? "it" : "them"}.`,
    invalid: (count: number) => `${changes(count)} that the app cannot read.`,
    failed: (count: number) => `${changes(count)} that the app could not combine with what is here, because of a fault in the app. Report the issue from this screen.`,
    conflicting: (count: number) => `${count === 1 ? "1 entry exists" : `${String(count)} entries exist`} in two different versions. Both are kept, and the app shows one of them.`,
  },
  acceptAhead: "Use the changes dated in the future",
  acceptAheadHint: "New entries on this device are then placed after them.",
  unsentTitle: "Records that were not sent",
  unsentBody: "They are kept on this device and missing on your other devices.",
  unsentReasons: {
    "too-large": "Too large to send",
    invalid: "Refused by the server",
    conflicting: "The server has a different version of this entry",
    partial: "Waiting for the rest of this run",
  },
  unsentKinds: { run: "Run", cell: "Cell", reminder: "Reminder", settings: "Settings" },
  unsentOpen: "Open",
  /** On a run that this device may hold only part of. It counts as no finished list meanwhile. */
  arrivingTitle: "Records of this run are still arriving",
  arriving: "Only part of it has arrived from your other devices. Until the sync finishes, this run does not count as a finished list, and you cannot go on with it.",
  runHeldTitle: "Some of this run's records from another device are missing here",
  runHeld: "The app could not use them. Until it can, this run does not count as a finished list, and you cannot go on with it. Account in Settings says why.",
  uncoveredTitle: "Part of this run may be missing here",
  uncovered: "It was recorded on another device with an earlier version of the app, so the app cannot tell whether all of it is here. Until it can, this run does not count as a finished list, and you cannot go on with it. Sync the device that recorded it, or import a file from that device.",
  headerlessTitle: "This run's details are missing here",
  headerless: "They say which unit it was for. Until they arrive from your other device, this run does not count as a finished list, and you cannot go on with it.",
  todayHoldTitle: "The latest finished run does not count",
  todayHoldBody: (title: string, when: string) => `${title}, finished ${when}: some of its records from another device are missing here.`,
  headerHeldTitle: "Some changes to this run's details are missing here",
  cellHeldTitle: "Some changes to this cell are missing here",
  cellsHeldTitle: "Some changes to your cells are missing here",
  cellsHeld: "They came from another device, and the app could not use them, so a cell or its expiry date may be out of date here. Check the dates on the cells themselves. Account in Settings says why.",
  heldHere: "They came from another device, and the app could not use them. Account in Settings says why.",
  reopenedTitle: "Another device reopened steps in this run",
  reopenedBody: "These steps have to be done again. What you typed for them here was cleared.",
  reopenedDismiss: "Go on",
  cellDeletedTitle: (serial: string) => `Cell ${serial} was deleted on another device`,
  cellReturned: "Its history was deleted with it, so these cells show as in service again. Check them against the cells in your unit.",
  cellReturnedAt: (serial: string, position: string) => `Cell ${serial}, position ${position}`,
  cellLost: (count: number) => `${count === 1 ? "1 entry" : `${String(count)} entries`} about the deleted cell ${count === 1 ? "was" : "were"} only on this device, and ${count === 1 ? "is" : "are"} gone too.`,
  cellDismiss: "Close this notice",
  /** In a delete confirmation, on a device that syncs. */
  deleteEverywhere: "This device syncs, so it is deleted on your other devices and on the server too.",
  /** In first run, once the server takes records. */
  firstRunTitle: "Already use this app on another device?",
  firstRunBody: "Sign in to the account that device syncs with. You can then bring its records and settings here. Otherwise, set up this device below.",
  /** In its place once signed in. */
  firstRunSignedInBody: "If another device syncs with this account, you can bring its records and settings here. Otherwise, set up this device below.",
  firstRunBring: "Bring my records here",
  firstRunNone: "The account holds no Choptima settings yet. Set up this device below.",
} as const;

function changes(count: number): string {
  return count === 1 ? "1 change" : `${String(count)} changes`;
}

export const SHEET = {
  back: "All runs",
  print: "Print",
  title: "Build sheet",
  recordLine: "This sheet records what the diver entered in Barefoot Choptima, an unofficial app. It states nothing about whether the unit is fit to dive.",
  diver: "Diver",
  unitSerial: "Unit serial",
  generation: "Generation",
  status: "Status",
  started: "Started",
  ended: "Ended",
  duration: "Duration",
  abandonedReason: "Why it was abandoned",
  officialDocument: "Official document",
  version: "List version",
  textPack: "Text",
  stepsTitle: "Steps",
  stepStatus: { pending: "Not done", completed: "Done", skipped: "Skipped", stale: "Redo", reverify: "Recheck" },
  /** Under a completed step that awaits a recheck after an idle gap. What it recorded is shown as it was. */
  recheckLine: "Awaits a recheck after an idle gap",
  unnumbered: "No official number",
  completedAt: "Done at",
  timerTitle: "Timer",
  timerRan: (ran: string, minimum: string) => `Ran ${ran}, minimum ${minimum}`,
  timerRanUnmeasured: unmeasuredTimer,
  timerStartedAt: (when: string) => `started ${when}`,
  timerOverride: "Finished early",
  reason: "Reason",
  corrected: (count: number) => `Completed ${String(count)} times; the most recent recorded completion is shown.`,
  reverified: "Recorded as confirmed again after a gap",
  delete: "Delete the run",
  deleteTitle: "Delete this run?",
  deleteBody: [
    "The run's events, drafts, and readings are removed from this device and cannot be recovered here. A deletion record (tombstone) stays on this device and travels in future JSON exports so importing an older export will not bring the run back, and importing this export elsewhere deletes the run there too.",
    "Status, History, Today, and each cell's page stop showing this run. Copies already saved in earlier exports are not affected.",
  ],
  deleteConfirm: "Delete the run",
} as const;

/** The unit history report: one printable record of the unit, its cells, and its recent builds. */
export const REPORT = {
  open: "Unit report",
  back: "All runs",
  print: "Print or save as PDF",
  printHint: "In the print dialog, choose Save as PDF to keep a file.",
  kicker: "Unit history report",
  title: (serial: string | undefined) => (serial === undefined ? "Your unit" : `Unit ${serial}`),
  recordLine: "This report records what the diver entered in Barefoot Choptima, an unofficial app, on this device. It states nothing about whether the unit is fit to dive, and it holds only what this device recorded.",
  printed: "Printed",
  runsRecorded: "Runs on this device",
  firstRecord: "First run recorded",
  noRuns: "None",
  cellsTitle: "Cells",
  cellsNote: "Every cell registered on this device, retired cells included. Readings are shown as typed.",
  noCells: "No cells are registered on this device.",
  type: "Type",
  status: "Status",
  expiry: "Expiry",
  manufactured: "Manufactured",
  unpackaged: "Unpackaged",
  doNotUseAfter: "Do not use after",
  notEntered: "Not entered",
  readings: "Readings recorded",
  latestReading: "Latest reading",
  latestValues: (air: string, oxygen: string) => `Air ${air}, oxygen ${oxygen}`,
  history: "History",
  buildsTitle: "Recent Builds and Quick checks",
  buildsNote: (count: number) => `The last ${String(count)} completed Builds and Quick checks, newest first. Each run's own build sheet in History has every step.`,
  noBuilds: "No completed Build or Quick check is recorded on this device.",
  columnWhen: "Finished",
  columnList: "List",
  columnDuration: "Duration",
  columnSkipped: "Skipped",
  columnEarly: "Timers finished early",
  columnFlags: "Flags",
  columnCells: "Cell check",
  columnUnit: "Unit serial",
  unitNotRecorded: "Not recorded",
  otherRun: (gas: "air" | "oxygen", position: string, when: string) => `The ${gas} reading is from another run, at position ${position}, taken ${when}.`,
  otherPosition: (gas: "air" | "oxygen", position: string, when: string) => `The ${gas} reading is from the same run, at position ${position}, taken ${when}.`,
  gasOtherUnit: (gas: "air" | "oxygen", unit: string) => `The ${gas} reading was recorded for ${unit}, not this unit.`,
  unitOfSerial: (serial: string) => `unit serial ${serial}`,
  unitOfGeneration: (generation: string) => `a ${generation} unit`,
  newerUnreadable: "A reading of this cell that may be newer is in a run from another version of the app, so it is not shown here. The latest reading above may not be this cell's latest.",
  newerUnresolved: "A reading of this cell that may be newer is in a run whose records the app cannot use, so it is not shown here. The latest reading above may not be this cell's latest. The run is in History.",
  onlyUnresolved: "This cell has a reading in a run whose records the app cannot use, so it is not shown here. The run is in History.",
  unresolvedBuilds: (count: number) => `${String(count)} finished ${count === 1 ? "Build or Quick check is" : "Builds and Quick checks are"} left out of this list, because the app cannot use ${count === 1 ? "its" : "their"} records. ${count === 1 ? "It is" : "They are"} in History.`,
  latestUnresolved: (list: string, when: string) => `The newest cell readings, from the ${list} finished ${when}, are in a run with a problem in its records, so its cell check is not shown here. An older check would not be the latest.`,
  noReadableReading: "This cell has a reading in a run from another version of the app, so it is not shown here.",
  readingOtherUnit: (unit: string) => `Recorded for ${unit}, not this unit.`,
  otherUnits: (count: number) => `${String(count)} completed ${count === 1 ? "Build or Quick check was" : "Builds and Quick checks were"} recorded for another unit and ${count === 1 ? "is" : "are"} left out of this report.`,
  noCellCheck: "No cell readings",
  latestCheckTitle: "Latest cell check",
  latestCheckFrom: (list: string, when: string) => `From ${list}, finished ${when}. Each run's own build sheet in History has its full cell check.`,
  noLatestCheck: "No completed Build or Quick check with cell readings is recorded on this device.",
  noLatestCheckThisUnit: "No completed Build or Quick check with cell readings is recorded for this unit on this device.",
  noBuildsThisUnit: "No completed Build or Quick check is recorded for this unit on this device.",
  latestUnknown: (list: string, when: string) => `The newest one, the ${list} finished ${when}, is from another version of the app, so its cell check cannot be shown here. An older check would not be the latest.`,
  cellCheckFrom: (when: string) => `Checked in the run finished ${when}.`,
  cellOwnCheck: "The full cell check from the run of this cell's latest reading",
  cellCheckOpen: (when: string) => `Checked in a run not yet finished, started ${when}.`,
} as const;

/**
 * A run's header: who dived it, on which unit, where, and with whom. Recorded with the run, so the
 * build sheet shows what was entered then, never what Settings holds now.
 */
export const RUN_DETAILS = {
  title: "Run details",
  diver: SHEET.diver,
  unitSerial: SHEET.unitSerial,
  location: "Location",
  buddy: "Buddy",
  surfacePressure: "Surface pressure (mbar)",
  optionalHint: "Optional. Kept on this device and in your exports; this app sends them nowhere.",
} as const;

export const CELLS = {
  intro: "Cells you register here are named with the readings each list records, and their dates put them on Today when they are due. The lists work without them: readings are then recorded by position.",
  add: "Add a cell",
  /** The four positions on the stage, and what each one last read. */
  positionsLabel: "Positions in the unit",
  noCell: "No cell",
  lastAir: "Last air reading, mV",
  lastOxygen: "Last oxygen reading, mV",
  lastRatio: "Oxygen-to-air ratio",
  none: "None",
  expires: "Expires",
  expired: "Expired",
  expiryUnknown: "Unknown",
  /** After a date worked out from the manufacture month. */
  estimate: "(estimate)",
  open: "Open this cell's record",
  latestReadings: "Latest readings",
  sparesTitle: "Spares",
  retiredTitle: "Retired",
  noSpares: "No spare cell is registered.",
  noRetired: "No cell has been retired.",
  /** For either list, while a cell that belongs in it has no details here. */
  noneWithDetails: "None with details on this device.",
  ratioFrom: (list: string, when: string) => `The ratio is from ${list}, ${when}. The air and oxygen readings shown were not both taken with it.`,
  emptyPosition: "No cell registered here",
  position: (position: string) => `Position ${position}`,
  noType: "Type not entered",
  statusInService: (position: string) => `In service at position ${position}`,
  statusSpare: "Spare",
  statusRetired: "Retired",
  suspect: "Suspect",
  back: "All cells",
  detailsTitle: "Details",
  expiryTitle: "Expiry",
  serial: "Serial",
  sensorType: "Sensor type",
  manufactureMonth: "Manufacture month",
  labelDate: "Do not use after (label)",
  unpackagedOn: "Left its packaging",
  notes: "Notes",
  notEntered: "Not entered",
  actionsTitle: "Position and marks",
  installAt: (position: string) => `Install at position ${position}`,
  installTitle: (position: string) => `Install at position ${position}?`,
  installDisplaces: (serial: string, position: string) => `Cell ${serial} is in service at position ${position} now. Installing this cell there makes cell ${serial} a spare.`,
  installDisplacesUnknown: (position: string) => `Another cell is in service at position ${position} now, and its details are missing here. Installing this cell there makes that one a spare.`,
  installConfirm: (position: string) => `Install at position ${position}`,
  remove: "Take out of service",
  noDetails: "Details missing",
  noDetailsTitle: (position: string) => `The details of the cell at position ${position} are missing here`,
  noDetailsBody: "The app does not have its dates, so it cannot tell you whether the cell has expired. Check the date on the cell itself. To bring the details here, sync the device you added the cell on, or import a file from it.",
  noDetailsSpareTitle: "A spare cell marked suspect has no details here",
  noDetailsSparesTitle: (count: number) => (count === 1 ? "A spare cell has no details here" : `${String(count)} spare cells have no details here`),
  noDetailsSparesBody: "The app does not have the serial number or the dates. Check the date on a spare before you install it. To bring the details here, sync the device you added the cell on, or import a file from it.",
  noDetailsSpareBody: "The app does not have its serial number. Check your spares before you install one. To bring the details here, sync the device you added the cell on, or import a file from it.",
  markSuspect: "Mark suspect",
  suspectTitle: "Mark this cell suspect",
  suspectDescription: "The cell shows as suspect here and on Today until the mark is cleared in this record. The manufacturer's manual requires replacing a cell suspected of current limiting before diving and recommends replacing suspect sensors immediately; this app applies the replace-before-diving rule to every suspect cell. Clearing the mark changes only this record, not the cell itself. The reason is kept in the cell's history exactly as written.",
  suspectConfirm: "Mark suspect",
  clearSuspect: "Clear the suspect mark in this record",
  retire: "Retire",
  retireTitle: "Retire this cell",
  retireDescription: "A retired cell leaves service and cannot be installed again. Its record, history, and readings stay. The reason is kept exactly as written.",
  retireConfirm: "Retire the cell",
  retiredNote: "This cell is marked retired in this record and cannot be installed again in the app.",
  edit: "Edit details",
  delete: "Delete the cell",
  deleteTitle: "Delete this cell?",
  deleteBody: [
    "The cell's details and history are removed from this device and cannot be recovered here. A deletion record (tombstone) stays on this device and travels in future JSON exports so importing an older export will not bring the cell back, and importing this export elsewhere deletes it there too.",
    "Readings already recorded in runs stay in those runs (runs never edit past events), and Status groups them by position instead of by cell. Copies already saved in earlier exports are not affected.",
  ],
  deleteRestoresTitle: (count: number) => (count === 1 ? "Another cell goes back in service" : "Other cells go back in service"),
  deleteRestores: (serial: string, position: string) =>
    `Cell ${serial} goes back in service at position ${position}: deleting this cell also deletes its install, which is what took ${serial} out. If ${serial} really came out of the unit, remove it from position ${position} after you delete this cell.`,
  deleteConfirm: "Delete the cell",
  historyTitle: "History",
  noHistory: "No change of position or mark is recorded for this cell.",
  historyInstalled: (position: string) => `Installed at position ${position}`,
  historyRemoved: "Taken out of service",
  historyDisplaced: (position: string, serial: string) => `Taken out of service: cell ${serial} was installed at position ${position}`,
  historyDisplacedUnknown: (position: string) => `Taken out of service: another cell was installed at position ${position}`,
  historySuspect: "Marked suspect",
  historyCleared: "Suspect mark cleared",
  historyRetired: "Retired",
  reason: "Reason",
  /** Under the reason field of the two cell dialogs. */
  savedInHistory: "Saved in the cell's history exactly as written.",
  chartsTitle: "Over time",
  trendTitle: "Trend",
  trendChart: "Oxygen readings for the trend",
  trendAsTyped: "As typed",
  trendNormalized: "Normalized",
  trendNormalizedValue: (value: string) => `${value} mV`,
  trendNoPressure: "no usable surface pressure",
  trendFlagLegend: "Flagged reading",
  readingsTitle: "Readings",
  readingsNote: "Each reading exactly as typed, newest first, with the list that recorded it.",
  noReadings: "No reading of this cell is recorded yet. A Build and a Quick check record cell readings while the cell is in service.",
  columnWhen: "When",
  columnList: "List",
  columnPosition: "Position",
  columnAir: "Air",
  columnOxygen: "Oxygen",
  columnCheck: "Cell check",
  noReading: "No reading",
  latestCheckTitle: "Latest cell check",
  latestCheckFrom: (list: string, when: string, position: string) => `From ${list}, ${when}, with this cell at position ${position}.`,
  noCheck: "No cell check has used this cell yet.",
} as const;

export const CELL_FORM = {
  addTitle: "Add a cell",
  editTitle: "Edit cell details",
  intro: "Copy each date from the cell's label and its packaging. The label is the authority.",
  serialLabel: "Serial",
  serialHint: "As printed on the cell.",
  serialRequired: "Type the serial to save the cell.",
  typeLabel: "Sensor type",
  typeHint: "Make and model, as you record it. Optional.",
  monthLabel: "Manufacture month",
  monthHint: "Year and month, for example 2026-03. Optional.",
  monthInvalid: "Type the month as year and month, for example 2026-03.",
  labelLabel: "Do not use after (label)",
  labelHint: "As the label prints it: a month, for example 2027-09 (counted from the first day of that month), or a full date, for example 2027-09-30. Optional.",
  labelInvalid: "Type the date as the label prints it: a month, for example 2027-09, or a full date, for example 2027-09-30.",
  unpackagedLabel: "Left its packaging",
  unpackagedHint: "The day the sealed package was opened, for example 2026-11-02. Optional.",
  dateInvalid: "Type a real date as year, month, and day, for example 2026-11-02.",
  notesLabel: "Notes",
  suggestionButton: (month: string) => `Use ${month}`,
  save: "Save the cell",
  cancel: "Cancel",
} as const;

export const SETTINGS = {
  /** What each row of the list is set to now. */
  values: {
    unit: (generation: string, rig: string) => `${generation}, ${rig}`,
    notEntered: "Not entered",
    off: "Off",
    reminders: (count: number) => (count === 0 ? "No reminders" : count === 1 ? "1 reminder" : `${count.toString()} reminders`),
    print: "Print",
    records: "This device only",
  },
  recordsTitle: "Export and import",
  unitTitle: "Unit and rig",
  /** Its three groups of fields. */
  unitParts: { unit: "Your unit", parts: "Unit parts", tanks: "Tanks & BCD" },
  modelNote: "Illustration only. The model cannot verify installation.",
  /** Beside the list on a wide screen. */
  overview: {
    change: "Change the rig",
    generation: "Unit",
    tanks: "Tanks",
    bcd: "BCD",
    stages: "Stage cylinders",
    none: "None",
    oxygen: "Oxygen cylinder",
    scrubber: "Scrubber",
    controller: "Controller",
    display: "Secondary display",
    extras: "Accessories",
    skidPlate: "Skid plate",
    scooterRing: "Scooter ring",
  },
  generationHint: "The lists differ between generations. A change applies to runs you start from now on; runs already started keep theirs.",
  serialOfOther: (serial: string, of: string, here: string) => `Serial ${serial} was entered on another device for a ${of} unit. This device is set to ${here}, so it is not used here. Type the serial of the unit you dive now.`,
  /** The same between asking about another generation and confirming it: the question was about the unit as it was. */
  unitChanged: "The unit was changed in another tab or on another device, so the generation was not changed. Check the generation and the serial, then choose again.",
  /** The unit was changed elsewhere between typing a serial and saving it. */
  serialUnitChanged: "The unit was changed in another tab or on another device, so the serial was not saved. Check the generation, then type the serial again.",
  pressureHint: "Pressures you type from now on are stored in this unit, exactly as typed. A run that already has a pressure in it keeps its unit. Stored values are never converted; charts convert only to plot mixed units on one axis.",
  /** A change of generation asks first. `which` is "first" or "second". */
  generationTitle: (which: string) => `Use the ${which} generation lists?`,
  generationBody: (which: string) => `Lists you start from now on are the ${which} generation lists. Runs already started keep theirs. Choose the generation of the unit you dive.`,
  generationConfirm: (which: string) => `Use the ${which} generation lists`,
  rigTitle: "Rig setup",
  rigIntro: "What you choose here changes the pictures and the 3D model, and no list, limit, or reading.",
  save: "Save",
  saved: "Saved.",
  timesTitle: "Time limits",
  ownChoice: "This limit is an app setting you choose: the manufacturer's manuals and checklists state no validity window.",
  idleLabel: "Idle gap before a recheck",
  idleHint: (min: string, max: string, fallback: string) => `From ${min} to ${max} minutes (24 hours). Default ${fallback} minutes. A run that sits idle longer than this is held until you record your return and recheck its steps.`,
  idleRefused: (min: string, max: string) => `Not saved. Type a whole number of minutes from ${min} to ${max}.`,
  staleLabel: "Age limit for a Build or Quick check",
  staleHint: (min: string, max: string, fallback: string) => `From ${min} to ${max} hours (7 days). Default ${fallback} hours. After that, Today suggests a new Build, and starting a Preflight asks for an acknowledgement.`,
  staleRefused: (min: string, max: string) => `Not saved. Type a whole number of hours from ${min} to ${max}.`,
  current: (value: string) => `Now ${value}.`,
  thresholdsTitle: "Cell check thresholds",
  thresholdsIntro: "A run's cell check uses these when the run is finished or abandoned. A finished run keeps the thresholds it recorded.",
  betweenLabel: "Between cells",
  absoluteLabel: "Against the expected ratio",
  thresholdBounds: (min: string, max: string) => `From ${min} to ${max}.`,
  thresholdRefused: (min: string, max: string) => `Not saved. Type a percentage from ${min} to ${max}, for example 3 or 3.5.`,
  useDefaults: "Use the defaults",
  signalsTitle: "Timer signals",
  signalsIntro: "When a timer reaches its minimum. Sound and vibration run only while the app is open and active; this version does not send background or lock-screen notifications.",
  sound: "Sound",
  vibration: "Vibration",
  vibrationHint: "Where the device can vibrate.",
  aboutTitle: "About",
  version: (version: string) => `Version ${version}`,
  license: "Barefoot Choptima is open source under the Apache 2.0 license.",
  projectLinks: "Project links",
  legal: "Legal",
  newTab: "opens in a new tab",
} as const;

/** The saved rig setups, above the rig's fields in Unit and rig. */
export const RIG_SETUPS = {
  group: "Saved setups",
  label: "Setup in use",
  add: "New setup",
  rename: "Rename",
  delete: "Delete",
  newName: "Name of the new setup",
  changedName: "Name of this setup",
  example: "Sidemount",
  copies: (name: string) => `It starts as a copy of ${name}. Change what differs after you create it.`,
  create: "Create",
  save: "Save",
  cancel: "Cancel",
  refused: { empty: "Type a name first.", taken: "Another setup has that name. Type a different one.", gone: "This setup was renamed or deleted in another tab or on another device. Press Cancel, then choose a setup." },
  full: (max: number) => `You have ${max.toString()} setups, the most the app keeps. Delete one to add another.`,
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteBody: "This cannot be undone. Your other setups and all your lists stay as they are.",
  deleteConfirm: "Delete the setup",
} as const;

/** The Preflight tag: a printed QR code whose address opens this app with a prompt to start Preflight. */
export const TAG = {
  title: "Preflight tag",
  intro: "Print this code and stick it on your unit. Scanning it with a phone camera opens this app with a prompt to start Preflight. Scanning starts nothing on its own.",
  addressLabel: "Address in the code",
  addressHint: "This app's own address. The code holds nothing else: no name, serial, or record.",
  imageLabel: "QR code that opens Preflight in this app",
  print: "Print the tag",
  printHint: "Prints the code alone. Laminate it or cover it with clear tape before it goes near water.",
  printCaption: "Barefoot Choptima: scan to open Preflight",
  promptTitle: "Opened from your Preflight tag",
  promptBody: "Nothing has started. Start Preflight when you are at the unit.",
  promptBodyUnresolved: "There is a problem with the records of the Preflight in progress, so it cannot be finished. Nothing new has started. Start Preflight when you are at the unit.",
  promptBodyActive: "A Preflight is already in progress. Nothing new has started.",
  start: "Start Preflight",
  continue: "Continue Preflight",
  close: "Not now",
} as const;

/** Status: comparing cells from a dive log file. Every word about a cell flag comes from the engine's divergence wording. */
export const DIVE_LOG = {
  title: "Compare cells from a dive log",
  intro: "Open a dive log your controller's software exported as a CSV file. Each cell's reading is charted against the others through the dive, and a stretch where one cell sits apart from the middle reading, or two cells sit apart from each other, is flagged as possible. The file is read on this device and nothing is saved.",
  choose: "Open a CSV file",
  close: "Close the log",
  reading: "Reading the file",
  fileLabel: "File",
  tooLarge: "This file is too large to read here.",
  unreadable: "This file could not be read as text.",
  malformed: "This file has a quoted value that is never closed, so its rows cannot be told apart. Nothing was compared. Export the log again and open the new file.",
  notFound: "No time column and cell columns were recognized. Pick them below.",
  columnsTitle: "Columns",
  columnsNote: "Recognized from the file's header. Change them if a column is wrong.",
  headerRow: "Header row",
  timeColumn: "Time column",
  timeUnit: "Time counts in",
  timeUnits: { seconds: "Seconds", milliseconds: "Milliseconds", minutes: "Minutes", clock: "Time into the dive (m:ss or h:mm:ss)", timeOfDay: "Time of day (h:mm:ss)" },
  cellColumn: (n: number) => `Cell ${String(n)} column`,
  noColumn: "None",
  unitLabel: "Cell readings are",
  units: { ppo2: "PPO2 (bar)", mv: "Millivolts (mV)" },
  needTwo: "Pick a time column and at least two cell columns.",
  unitChoose: "Choose a unit",
  needUnit: "Choose what the cell readings are. Nothing is compared until you do.",
  timeUnitChoose: "Choose a time unit",
  needTimeUnit: "Choose what the time column counts in. Its header does not say, so nothing is compared until you do.",
  backwards: (count: number) => `This log is not in time order: ${String(count)} ${count === 1 ? "row has a time" : "rows have a time"} earlier than the row before. It was not charted or compared. Check the time column and the export.`,
  /** `cells` as "cell 3" or "cell 1 and cell 3". */
  unitConflict: (cells: string) => `The column header for ${cells} names a different unit from the one chosen for the cell readings, such as kPa, mbar, or millivolts. Nothing is compared until every cell column is in the chosen unit.`,
  repeated: "Each cell needs its own column, and no cell can use the time column. A column used twice would count one sensor twice.",
  thresholdsTitle: "Comparison thresholds",
  thresholdsNote: "For this comparison only; nothing is saved. The defaults are this app's starting point, not a published limit.",
  percentLabel: "PPO2 apart by more than",
  percentHint: (min: string, max: string) => `A share of the middle reading (the average when there are two), from ${min}% to ${max}%, in whole percent.`,
  secondsLabel: "For at least",
  secondsHint: (min: string, max: string) => `From ${min} to ${max} seconds.`,
  refused: "Not used. Type a value inside the bounds.",
  thresholdsInvalid: "Nothing is compared until both thresholds are inside their bounds.",
  chartTitle: "Cells through the dive",
  chartAxisBar: "PPO2 (bar)",
  chartAxisMv: "Millivolts (mV)",
  chartTime: "Minutes into the dive",
  chartTimeFromFirst: "Minutes from the log's first sample",
  timeOfDayNote: "This log gives times of day, so every time here, including \"into the dive\" below, counts from its first sample. If the export began after the dive started, the times into the dive are later by that much.",
  chartLabel: (cells: number, minutes: string) => `Line chart of ${String(cells)} cells over ${minutes} minutes. Flagged stretches are listed below the chart, and its readings are in the table after it.`,
  flagLegend: "Possible divergence",
  thinned: "The chart draws fewer samples so it stays readable, keeping the lowest and highest reading of each part and the edges of every flagged stretch. The comparison used every sample.",
  cellLegend: (n: number) => `Cell ${String(n)}`,
  tableTitle: "Readings as a table",
  tableNote: "The samples the chart draws, in time order. A reading inside a flagged stretch is marked.",
  tableTime: "Time into the dive",
  tableTimeFromFirst: "Time from the first sample",
  tableNoReading: "No reading",
  skipped: (count: number) => `${String(count)} ${count === 1 ? "row" : "rows"} without a readable time ${count === 1 ? "was" : "were"} left out.`,
  noSamples: "No rows with a readable time and cell readings were found under the header.",
} as const;

/** The other Barefoot apps. Plain links: nothing is sent to them and nothing comes back. */
export const SIBLINGS = {
  title: "Other Barefoot apps",
  intro: "Separate apps from the same family. Each opens in a new tab, and no record goes from one app to another.",
  blenderName: "Barefoot Blender",
  blenderPurpose: "Gas blending and analysis calculations for your oxygen, diluent, and bailout fills.",
  plannerName: "Barefoot Planner",
  plannerPurpose: "Dive planning, including the bailout gases a plan uses.",
  mixPointer: "Blending the next fill? Open Barefoot Blender",
  bailoutPointer: "Planning with this bailout? Open Barefoot Planner",
  newTab: "opens in a new tab",
  /** The app switcher. */
  family: "Barefoot apps",
  choptimaShort: "Choptima",
  thisApp: "This app",
  blenderShort: "Blender",
  blenderDoes: "Gas blending",
  plannerShort: "Planner",
  plannerDoes: "Dive planning",
  switcherNote: "The others open in a new tab. No record goes from one app to another.",
} as const;

/** In Export and import, on a device that does not sync. */
export const STORAGE = {
  title: "Keeping your records",
  /** The browser has not agreed to keep them, or does not say. */
  risk: "The browser can remove this app's records, for example when you have not opened the app for a while or the device is short of space.",
  /** After `risk`: what helps, by whether the app runs installed. */
  help: "Asking the browser to keep them makes that less likely.",
  helpInstall: "Installing the app, or asking the browser to keep them, makes that less likely.",
  request: "Ask the browser to keep this data",
  kept: "The browser has agreed to keep this app's records. Clearing the site's data still removes them.",
  refused: "The browser did not agree. Each browser decides by its own rules. Export everything below and save the file somewhere else to have a copy.",
  noAnswer: "This browser offers no way to ask. Export everything below and save the file somewhere else to have a copy.",
} as const;

export const EXPORT = {
  title: "Export",
  statement: "The browser's storage is not a backup. Clearing site data, or uninstalling the app on platforms that clear its storage, removes the records stored here. This app keeps no copy outside this browser until you export one.",
  json: "Export everything (JSON)",
  jsonHint: "Every run, cell, draft, deletion record, and setting kept on this device, as stored. This is the file you can import.",
  csv: "Export runs (CSV)",
  csvHint: "One row per recorded value, as typed, for a spreadsheet. It cannot be imported.",
  lastExport: "Last export of everything on this device",
  never: "None yet on this device.",
  /** Under the last export time: what the time means. */
  lastExportMeaning: "The time this app made the file. It cannot tell whether the file was saved or is still there.",
  failedTitle: "No file was made",
  failedBody: "The records could not be read for the export. Nothing was changed. Try again.",
  /** The native apps: the file could not be written, or the share sheet could not open. */
  saveFailedBody: "The file could not be written or offered for sharing on this device. Nothing was changed. Try again.",
} as const;

export const IMPORT = {
  title: "Import",
  intro: "Import a JSON export of this app. An import is all or nothing: any damaged record or conflicting event id aborts it without changing this device. For runs and cells, it merges the union of their events, keeps the later value of each run detail, cell detail, reminder field, and setting by its clock stamp, keeps the later draft, and applies any deletion record (tombstone) from either side permanently. On a device that syncs, a file does not change your name, theme, or pressure unit: your account has them.",
  choose: "Import a file",
  reading: "Reading the file",
  refusedTitle: "Not imported",
  nothingChanged: "Nothing on this device was changed.",
  tooLarge: (limit: string) => `The file is larger than the ${limit} import limit, so it was not read.`,
  notExport: "The file is not an export of this app.",
  unreadable: "The file could not be read.",
  newer: "The file was made by a newer version of this app. Update the app, then import it again.",
  malformed: "The file is damaged or incomplete.",
  conflict: "The file holds an event that differs from the one with the same id on this device.",
  futureTitle: "Times ahead of this device's clock",
  futureBody: (count: number, latest: string) => `The file holds ${String(count)} ${count === 1 ? "time" : "times"} more than a day ahead of this device's clock. The latest is ${latest}.`,
  futureCheck: "Check this device's date and time first. If they are wrong, correct them and import the file again.",
  importAnyway: "Import anyway",
  anywayTitle: "Import with times ahead of this device?",
  anywayBody: (latest: string) => `Until the real time passes ${latest}, this device orders every new record after the imported ones. This cannot be undone.`,
  anywayConfirm: "Import anyway",
  futureLimitBody: (latest: string) => `The file holds a time more than 10 years ahead of this device's clock (${latest}). It cannot be imported.`,
  doneTitle: "Imported",
  reportEventsAdded: "Events added",
  reportEventsPresent: "Events already on this device",
  reportRecordsWritten: "Records written",
  reportRecordsKept: "Records kept because this device held the newer stamp or a deletion record, or your account has the setting",
  reportSkipped: "Events and drafts skipped because their run or cell has a deletion record",
  reportFuture: "Times ahead of this device's clock, accepted",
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
  /** Another tab or window deleted the run or the cell first, so storage kept nothing (title: commandTitle). */
  runDeletedBody: "This run was deleted in another tab or on another device, so nothing was recorded.",
  cellChangedBody: "This cell's record changed after you opened this form, in another tab, on another device, or by an import. The newer version is kept, and nothing you typed here was saved. Select Cancel, then edit the cell again to change it.",
  cellDeletedBody: "This cell was deleted in another tab or on another device, so nothing was recorded.",
  cellsChangedBody: "Your cells changed in another tab or on another device, so nothing was recorded. This page now shows them as they stand. Check it, then try again.",
  readingReplacedTitle: (positions: string) => `The cell at position ${positions} is another one now`,
  readingReplacedBody: "What you typed was a reading of the cell that was there before, so it is not used. Type the reading of the cell that is installed now.",
  pressureUnitTitle: (unit: string) => `Type the pressure again in ${unit}`,
  pressureUnitBody: (typed: string, unit: string) => `What you typed is in ${typed}, and this run records its pressures in ${unit}, so it is not used.`,
  readingUnknownTitle: (positions: string) => `Type the cell readings again (position ${positions})`,
  readingUnknownBody: "What was typed is from an earlier version of the app, which did not note which cell each reading was of, so it is not used.",
  stepCellsChangedBody: "Your cells changed in another tab or on another device, so nothing was recorded. Check that the readings you typed are from the cells now installed, then try again.",
  /** Another tab or window changed the run after this one checked the action (title: commandTitle). */
  runChangedBody: "This run changed in another tab or on another device, so nothing was recorded. Check the step as it stands now, then try again.",
  /** What a start is judged by changed since Today showed it, or since its confirmation opened (title: notStartedTitle). */
  notStartedTitle: "Not started",
  startChangedBody: "The last Build or Quick check, the cells, or the settings are no longer what Today showed, so this list was not started. Today now shows them as they stand. Check them, then start again.",
  /** A run's details typed here were not written, because the run ended first (title: notSavedTitle). */
  detailsEndedBody: "The run was finished or abandoned before the details you typed were saved, so they were not added. A finished run's record does not change.",
  /** The same, because its records no longer fit together (title: notSavedTitle). */
  detailsUnresolvedBody: "This run's records changed before the details you typed were saved, and it can no longer be finished, so they were not added.",
  /** Storage dropped typed values: the step was completed or reset elsewhere since they were typed. */
  draftDroppedBody: "This step changed in another tab or on another device, so what you typed was not saved. The screen now shows the step as it stands. Enter its values again.",
  /** Storage kept a draft typed later in another tab or window over this one. */
  draftReplacedBody: "Values typed for this step later in another tab or window of the app were saved instead of yours. The screen now shows those values.",
  /** A draft of typed values could not be written; the values stay on screen. */
  draftNotSavedBody: "What you typed is still on screen but was not saved on this device, so closing or reloading the page would lose it.",
} as const;

/**
 * What a command error means, in the app's words. The engine has already decided; nothing changed.
 * `stepLabel` names a step the error points to ("step 13", "item 4"), where the caller knows the
 * run's content; without it the text names no step.
 */
export function commandErrorText(error: CommandError | { readonly code: string }, stepLabel?: (stepId: string) => string): string {
  switch (error.code) {
    case "missing-value":
      return "A required field has no value.";
    case "invalid-gas":
      return GAS_ENTRY_ERROR;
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
    case "timer-started-elsewhere":
      return "The timer was started on another device, so its time does not count here. Restart it on this device, or finish early with a reason.";
    case "reason-too-short":
      return "Write a reason of at least 3 characters.";
    case "idle-gap":
      return "gapSeconds" in error && error.gapSeconds !== undefined ? "The run sat idle past your setting. Record your return first." : "How long the run sat is not known. Record your return first.";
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
    case "records-missing":
      return "Some of this run's records are not on this device, so it cannot go on here.";
    case "already-completed":
    case "not-pending":
    case "not-reopenable":
      return "This step changed state. The screen now shows its current state.";
    case "not-awaiting-reverification":
      return "This step is not waiting to be confirmed again. The screen shows its current state.";
    case "must-run-again":
      return "After an idle gap this step is not confirmed again. Reopen it and run it again.";
    case "earlier-step-pending": {
      const label = "earlierStepId" in error && typeof error.earlierStepId === "string" ? stepLabel?.(error.earlierStepId) : undefined;
      if (label === undefined) return "A step that comes before this one is still pending, so this step cannot be done yet.";
      return `${label.charAt(0).toUpperCase()}${label.slice(1)} comes before this step and is still pending, so this step cannot be done yet.`;
    }
    case "stamp-not-later":
      return "The device clock could not stamp this action after the last one. Try again.";
    default:
      return `The action was refused (${error.code}).`;
  }
}

/**
 * The native subscription. Shown only in the iOS and Android apps; the website has no subscription
 * and never shows these words. The paywall opens only when a build (Assembly or Survival) is about
 * to start, and never stops a run already in progress.
 */
export const SUBSCRIPTION = {
  title: "Barefoot Choptima Pro",
  settingsTitle: "Subscription",
  gateBody: "Starting a new Build or Quick check in the app needs a Pro subscription. Without it you can still finish one already in progress, run Preflight and the after-dive and end-of-day lists, and use History, Cells, Maintenance, Status, and export. The website stays free.",
  price: (price: string) => `${price} a year`,
  priceLoading: "Reading the price from the store.",
  priceUnknown: "The store did not return a price. Check the connection and try again.",
  retryPrice: "Try again",
  renews: (store: string) => `Renews automatically every year until you cancel it. Cancel at least 24 hours before the renewal date in your ${store} account settings; refunds are handled by ${store}.`,
  network: "Subscribing, restoring, and the first check of your subscription need an internet connection.",
  store: { ios: "App Store", android: "Google Play" } as const,
  subscribe: "Subscribe",
  restore: "Restore purchases",
  manage: "Manage subscription",
  notNow: "Not now",
  working: "Waiting for the store",
  privacy: "Privacy policy",
  terms: "Terms of use",
  newTab: "opens outside the app",
  activeTitle: "Pro is active",
  activeUntil: (date: string) => `Renews or ends on ${date}.`,
  activeNoDate: "The store did not say when it renews.",
  inactive: "No Pro subscription is active on this store account. Starting a new Build or Quick check needs one.",
  restoredNone: "The store found no Pro subscription for this store account.",
  problemTitle: "The subscription could not be checked",
  problems: {
    "not-configured": "This version of the app has no store key, so it cannot reach the subscription.",
    "no-offer": "The store has no subscription for this app yet.",
    unavailable: "The store did not answer. Check the connection and try again.",
  } as const,
} as const;

/** The hosted legal pages, opened outside the app from the paywall. */
export const LEGAL_URLS = {
  privacy: "https://choptima.barefootdive.app/privacy/",
  terms: "https://choptima.barefootdive.app/terms/",
} as const;
