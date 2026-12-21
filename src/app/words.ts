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
import type { CommandError } from "../engine";
import type { BrowserAnswer } from "../platform/storageFacts";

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

/**
 * The version of the first-run notice below. It rises whenever the points change, and a settings
 * record that holds an acknowledgement of an older version shows the notice again.
 */
export const NOTICE_VERSION = 1;

export const FIRST_RUN = {
  eyebrow: "Before you start",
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
  personalHint: "Optional. Kept on this device and in your own exports, and sent nowhere.",
  restoreTitle: "Restoring records?",
  restoreBody: "If you have a JSON export of this app, for example from another browser or device, you can import it here instead of setting up again.",
  setupEyebrow: "Setup",
  setupTitle: "Your unit",
  setupIntro: "These choices are stored on this device and sent nowhere.",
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
  /** One line while the device holds records, the app is not installed, and storage is not persistent. */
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
  "no-build": "No build is recorded on this device.",
  "build-stale": "The last build is older than your stale-build setting.",
  "after-build": "A build was completed. Preflight comes before every entry.",
  "after-preflight": "A Preflight was completed. After the dive, run the after-dive items. A new diving day starts with a build: Assembly, or Survival as the short form.",
  "after-dive": "The after-dive items were completed. Before the next dive, run Survival and then Preflight. Once the day's diving is over, run the end-of-day items.",
  "after-dive-stale": "The after-dive items were completed. The last build is older than your stale-build setting, so a build comes before the next dive. Once the day's diving is over, the end-of-day items close the day.",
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
  /** Above the first step of a build, and at the top of its list of steps: the Today lines for cells in service. */
  dueTitle: "Cells in service that are due",
} as const;

export const RESUME = {
  title: "This run sat idle",
  gapLabel: "Sat idle",
  awaitingLabel: "Steps to recheck",
  body: "Nothing can be recorded until you record your return. Then each step listed is confirmed again or reopened, before the run continues.",
  record: "Record the return",
  recheckTitle: "Recheck before you continue",
  recheckBody: "Confirm each step again, or reopen it to redo it. A step with a timer is reopened and run again. Confirming records a confirmation only: what was recorded stays as it was.",
  /** The one action for a step with a timer after a gap: it is never confirmed. `label` is "step 25" or "item 4". */
  reopenToRunAgain: (label: string) => `Reopen ${label} to run it again`,
  heldAt: "Held at",
  confirm: (label: string) => `Confirm ${label} again`,
  recheckNow: "Recheck now",
  noneAwaiting: "No step needs a recheck. Record the return to continue.",
  /** Under the recheck body: whose rule a recheck after a gap is. */
  recheckOrigin: "Rechecks after a gap are this app's addition. The manufacturer's lists have no such step.",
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

export const STATUS = {
  /** The legend's one neutral name for the flag marker; each point's own words come from the wording modules. */
  flagLegend: "Flagged reading",
  intro: "What your records show over time. Every value is shown as typed.",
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
  millivolts: "Millivolts (mV)",
  ratioAxis: "Ratio",
  expectedRatio: (value: string) => `Expected ratio ${value}`,
  band: (percent: string) => `Plus or minus ${percent}`,
  positionLine: (position: string) => `Position ${position}`,
  moreLines: (count: number) => `The charts show the four cells or positions read most recently. ${String(count)} more ${count === 1 ? "has" : "have"} readings in this period; each cell's page has its full history.`,
  cellsEmpty: "Cell readings appear here once Assembly or Survival records them.",
  everyCellTitle: "Every cell",
  everyCellNote: "Each cell, retired ones included, opens to its full history as a chart and a table.",
  noCells: "No cells are registered. The charts follow each position.",
  electronicsTitle: "Electronics",
  externalChart: "External battery",
  internalChart: "Internal battery",
  volts: "Volts (V)",
  minimumLine: (value: string) => `Minimum ${value} V`,
  batteryEmpty: "Battery voltages appear here once Assembly or Survival records them.",
  gasTitle: "Gas",
  cylinderChart: "Oxygen cylinder pressure",
  atBuild: "At the build",
  afterDive: "After the dive",
  leakChart: "Leak-down test",
  leakStart: "Start",
  leakEnd: "End",
  pressureAxis: (unit: string) => `Pressure (${unit})`,
  pressureEmpty: "Pressures appear here once Assembly or Post Dive records them.",
  leakEmpty: "Leak-down pressures appear here once Assembly records them.",
  mixChart: "Analyzed mixes",
  bailoutChart: "Analyzed bailout",
  percentAxis: "Percent (%)",
  oxygenO2: "Oxygen, O2",
  diluentO2: "Diluent, O2",
  diluentHe: "Diluent, He",
  bailoutO2: "Bailout, O2",
  bailoutHe: "Bailout, He",
  mixEmpty: "Analyzed mixes appear here once Assembly records them.",
  scrubberTitle: "Scrubber",
  scrubberNone: "The scrubber appears here once an Assembly is completed.",
  scrubberBuild: "Latest Assembly",
  scrubberKind: "Scrubber",
  scrubberSorb: "Sorb",
  scrubberCondition: "Condition",
  scrubberMinutes: "Minutes entered",
  notRecorded: "Not recorded",
  diveTimeSince: "Dive time recorded since",
  diveCount: (count: number) => `${String(count)} ${count === 1 ? "dive" : "dives"}`,
  activityTitle: "Activity",
  completedRuns: "Completed",
  dives: "Dives logged",
  diveTime: "Dive time logged",
  sinceBuild: "Since the last build",
  noBuild: "No build completed",
  recentBuilds: "Recent builds",
  noBuilds: "Completed builds appear here with their counts.",
  columnList: "List",
  columnWhen: "Started",
  columnSkipped: "Skipped",
  columnEarly: "Timers finished early",
  columnFlags: "Out of range",
} as const;

export const HISTORY = {
  intro: "Every run on this device, newest first. A run opens as its build sheet.",
  emptyTitle: "No runs yet",
  empty: "Runs appear here once you start a list from Today.",
  columnSkipped: "Skipped",
  columnOverrides: "Overrides",
  columnFlags: "Flags",
  status: { active: "In progress", completed: "Completed", abandoned: "Abandoned" },
  openSteps: "Finished with open steps",
  unknownVersion: "Content version not held",
} as const;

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
  timerStartedAt: (when: string) => `started ${when}`,
  timerOverride: "Finished early",
  reason: "Reason",
  corrected: (count: number) => `Completed ${String(count)} times; the last completion stands.`,
  reverified: "Confirmed again after a gap",
  delete: "Delete the run",
  deleteTitle: "Delete this run?",
  deleteBody: [
    "The run's record, its events, and its readings are removed from this device permanently, and this cannot be undone.",
    "Status, History, Today, and each cell's page stop showing it.",
  ],
  deleteConfirm: "Delete the run",
} as const;

/** The unit history report: one printable record of the unit, its cells, and its recent builds. */
export const REPORT = {
  open: "Unit report",
  openHint: "One printable record of your unit, its cells, and its recent builds, for a service or a sale.",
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
  buildsTitle: "Recent builds",
  buildsNote: (count: number) => `The last ${String(count)} completed Assembly or Survival runs, newest first. Each run's own build sheet in History has every step.`,
  noBuilds: "No completed build is recorded on this device.",
  columnWhen: "Finished",
  columnList: "List",
  columnDuration: "Duration",
  columnSkipped: "Skipped",
  columnEarly: "Timers finished early",
  columnFlags: "Out of range",
  columnCells: "Cell check",
  columnUnit: "Unit serial",
  unitNotRecorded: "Not recorded",
  otherUnits: (count: number) => `${String(count)} completed ${count === 1 ? "build was" : "builds were"} recorded for another unit serial and ${count === 1 ? "is" : "are"} left out of this report.`,
  noCellCheck: "No cell readings",
  latestCheckTitle: "Latest cell check",
  latestCheckFrom: (list: string, when: string) => `From ${list}, finished ${when}. Each run's own build sheet in History has its full cell check.`,
  noLatestCheck: "No completed build with cell readings is recorded on this device.",
  noLatestCheckThisUnit: "No completed build with cell readings is recorded for this unit serial on this device.",
  noBuildsThisUnit: "No completed build is recorded for this unit serial on this device.",
  latestUnknown: (list: string, when: string) => `The newest build, ${list} finished ${when}, was made with a list version this build does not hold, so its cell check cannot be shown here. An older check would not be the latest.`,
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
  optionalHint: "Optional. Kept on this device and in your exports, and sent nowhere.",
} as const;

export const CELLS = {
  intro: "Cells you register here are named with the readings each list records, and their dates put them on Today when they are due. The lists work without them: readings are then recorded by position.",
  add: "Add a cell",
  inServiceTitle: "In service",
  sparesTitle: "Spares",
  retiredTitle: "Retired",
  noSpares: "No spare cell is registered.",
  noRetired: "No cell has been retired.",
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
  installConfirm: (position: string) => `Install at position ${position}`,
  remove: "Take out of service",
  markSuspect: "Mark suspect",
  suspectTitle: "Mark this cell suspect",
  suspectDescription: "The cell shows as suspect here and on Today until you clear the mark. The reason is kept in the cell's history exactly as written.",
  suspectConfirm: "Mark suspect",
  clearSuspect: "Clear the suspect mark",
  retire: "Retire",
  retireTitle: "Retire this cell",
  retireDescription: "A retired cell leaves service and cannot be installed again. Its record, history, and readings stay. The reason is kept exactly as written.",
  retireConfirm: "Retire the cell",
  retiredNote: "This cell is retired. It cannot be installed again.",
  edit: "Edit details",
  delete: "Delete the cell",
  deleteTitle: "Delete this cell?",
  deleteBody: [
    "The cell's record and history are removed from this device permanently, and this cannot be undone.",
    "The readings it took stay in their runs, and Status shows them by position.",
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
  readingsTitle: "Readings",
  readingsNote: "Each reading exactly as typed, newest first, with the list that recorded it.",
  noReadings: "No reading of this cell is recorded yet. Assembly and Survival record cell readings while the cell is in service.",
  columnWhen: "When",
  columnList: "List",
  columnPosition: "Position",
  columnAir: "Air",
  columnOxygen: "Oxygen",
  columnCheck: "Cell check",
  flagged: "Flagged",
  noFlag: "No flag",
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
  labelHint: "As the label prints it: a month, for example 2027-09, or a full date, for example 2027-09-30. Optional.",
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
  unitTitle: "Your unit",
  generationHint: "The lists differ between generations. A change applies to runs you start from now on; runs already started keep theirs.",
  pressureHint: "Pressures you type from now on are recorded in this unit, exactly as typed. A recorded value is never converted.",
  /** A change of generation asks first. `which` is "first" or "second". */
  generationTitle: (which: string) => `Use the ${which} generation lists?`,
  generationBody: (which: string) => `Lists you start from now on are the ${which} generation lists. Runs already started keep theirs. Choose the generation of the unit you dive.`,
  generationConfirm: (which: string) => `Use the ${which} generation lists`,
  peopleTitle: "Diver and unit",
  save: "Save",
  saved: "Saved.",
  timesTitle: "Time limits",
  ownChoice: "This is your own choice: no published validity window exists.",
  idleLabel: "Idle gap before a recheck",
  idleHint: (min: string, max: string, fallback: string) => `From ${min} to ${max} minutes (24 hours). Default ${fallback} minutes. A run that sits idle longer than this is held until you record your return and recheck its steps.`,
  idleRefused: (min: string, max: string) => `Not saved. Type a whole number of minutes from ${min} to ${max}.`,
  staleLabel: "A build counts as stale after",
  staleHint: (min: string, max: string, fallback: string) => `From ${min} to ${max} hours (7 days). Default ${fallback} hours. After that, Today suggests a new build, and starting a Preflight asks for an acknowledgement.`,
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
  signalsIntro: "When a timer reaches its minimum. They play only while the app is showing: a web page cannot signal from a locked phone.",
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
  promptBodyActive: "A Preflight is already in progress. Nothing new has started.",
  start: "Start Preflight",
  continue: "Continue Preflight",
  close: "Not now",
} as const;

/** Status: comparing cells from a dive log file. Every word about a cell flag comes from the engine's divergence wording. */
export const DIVE_LOG = {
  title: "Compare cells from a dive log",
  intro: "Open a dive log your controller's software exported as a CSV file. Each cell's reading is charted against the others through the dive, and a stretch where one cell sits apart is flagged as possible. The file is read on this device and nothing is saved.",
  choose: "Open a CSV file",
  close: "Close the log",
  reading: "Reading the file",
  fileLabel: "File",
  tooLarge: "This file is too large to read here.",
  unreadable: "This file could not be read as text.",
  notFound: "No time column and cell columns were recognized. Pick them below.",
  columnsTitle: "Columns",
  columnsNote: "Recognized from the file's header. Change them if a column is wrong.",
  headerRow: "Header row",
  timeColumn: "Time column",
  timeUnit: "Time counts in",
  timeUnits: { seconds: "Seconds", milliseconds: "Milliseconds", minutes: "Minutes", clock: "Minutes and seconds (m:ss)" },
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
  repeated: "Each cell needs its own column, and no cell can use the time column. A column used twice would count one sensor twice.",
  thresholdsTitle: "Comparison thresholds",
  thresholdsNote: "For this comparison only; nothing is saved. The defaults are this app's starting point, not a published limit.",
  barLabel: "PPO2 apart by more than",
  barHint: (min: string, max: string) => `A PPO2 difference from ${min} to ${max} bar, to two decimal places.`,
  secondsLabel: "For at least",
  secondsHint: (min: string, max: string) => `From ${min} to ${max} seconds.`,
  refused: "Not used. Type a value inside the bounds.",
  thresholdsInvalid: "Nothing is compared until both thresholds are inside their bounds.",
  chartTitle: "Cells through the dive",
  chartAxisBar: "PPO2 (bar)",
  chartAxisMv: "Millivolts (mV)",
  chartTime: "Minutes into the dive",
  chartLabel: (cells: number, minutes: string) => `Line chart of ${String(cells)} cells over ${minutes} minutes. Flagged stretches are listed below the chart.`,
  flagLegend: "Possible divergence",
  thinned: "The chart draws fewer samples so it stays readable, keeping the lowest and highest reading of each part and the edges of every flagged stretch. The comparison used every sample.",
  cellLegend: (n: number) => `Cell ${String(n)}`,
  skipped: (count: number) => `${String(count)} ${count === 1 ? "row" : "rows"} without a readable time ${count === 1 ? "was" : "were"} left out.`,
  noSamples: "No rows with a readable time and cell readings were found under the header.",
} as const;

/** The other Barefoot apps. Plain links: nothing is sent to them and nothing comes back. */
export const SIBLINGS = {
  title: "Other Barefoot apps",
  intro: "Separate apps from the same family. Each opens in a new tab, and no record goes from one app to another.",
  blenderName: "Barefoot Blender",
  blenderPurpose: "Gas blending and analysis calculations for your oxygen, diluent, and bailout fills.",
  diveName: "Barefoot Dive",
  divePurpose: "Dive planning, including the bailout gases a plan uses.",
  mixPointer: "Blending the next fill? Open Barefoot Blender",
  bailoutPointer: "Planning with this bailout? Open Barefoot Dive",
  newTab: "opens in a new tab",
} as const;

export const STORAGE = {
  title: "Storage",
  installedLabel: "Running as",
  installed: { yes: "An installed app", no: "A browser tab", unknown: "Not known: this browser does not say" } satisfies Record<BrowserAnswer, string>,
  persistedLabel: "Persistent storage",
  persisted: { yes: "Granted by the browser", no: "Not granted", unknown: "Not known: this browser does not say" } satisfies Record<BrowserAnswer, string>,
  statement: [
    "A browser can remove what a site saves, for example when the site has not been opened for a while or the device is short of space.",
    "Installing the app and persistent storage make that less likely.",
    "An exported file is the only copy outside this browser.",
  ],
  request: "Ask the browser to keep this data",
  answerTitle: "The browser's answer",
  answer: {
    yes: "The browser granted persistent storage.",
    no: "The browser did not grant persistent storage. Each browser decides by its own rules.",
    unknown: "This browser offers no way to ask.",
  } satisfies Record<BrowserAnswer, string>,
} as const;

export const EXPORT = {
  title: "Export",
  statement: "The browser's storage is not a backup. Clearing the site's data or removing the app removes the records. An exported file is the only copy outside this browser.",
  json: "Export everything (JSON)",
  jsonHint: "Every run, cell, and setting, exactly as stored. This is the file you can import.",
  csv: "Export runs (CSV)",
  csvHint: "One row per recorded value, as typed, for a spreadsheet. It cannot be imported.",
  lastExport: "Last export of everything on this device",
  never: "None yet on this device.",
  /** Under the last export time: what the time means. */
  lastExportMeaning: "The time this app made the file. It cannot tell whether the file was saved or is still there.",
  failedTitle: "No file was made",
  failedBody: "The records could not be read for the export. Nothing was changed. Try again.",
} as const;

export const IMPORT = {
  title: "Import",
  intro: "Import a JSON export of this app. An import is all or nothing. It adds what this device does not hold, keeps the newer copy of anything held in both, and deletes here a run or cell the file records as deleted.",
  choose: "Import a file",
  reading: "Reading the file",
  refusedTitle: "Not imported",
  nothingChanged: "Nothing on this device was changed.",
  tooLarge: (limit: string) => `The file is larger than ${limit}, so it was not read. Years of records are a few megabytes.`,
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
  reportRecordsKept: "Records kept because this device held the newer copy",
  reportSkipped: "Skipped because their run or cell is deleted",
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
  runDeletedBody: "This run was deleted in another tab or window of the app, so nothing was recorded.",
  cellDeletedBody: "This cell was deleted in another tab or window of the app, so nothing was recorded.",
  /** A draft of typed values could not be written; the values stay on screen. */
  draftNotSavedBody: "What you typed is still on screen but was not saved on this device, so closing or reloading the page would lose it.",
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
    case "must-run-again":
      return "This step has a timer. Reopen it and run it again.";
    case "stamp-not-later":
      return "The device clock could not stamp this action after the last one. Try again.";
    default:
      return `The action was refused (${error.code}).`;
  }
}
