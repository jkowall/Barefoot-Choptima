/**
 * Interface primitives: the shared ones from barefoot-design, and those only this app has. Each is a
 * typed React component styled only by that package's classes and those in src/styles.
 * The gallery at #/gallery shows every one in every state.
 */
export * from "barefoot-design";
export { AppShell, DEFAULT_NAVIGATION, type AppShellProps, type NavigationItem, type RouteKey } from "./AppShell";
export { MarkerShape, SeriesKey, SERIES_PATTERNS, SERIES_SHAPES } from "./chartMarks";
export { UnofficialNotice, UNOFFICIAL_NOTICE, severityTone } from "./feedback";
export * from "./icons";
export { LineChart, type LineChartProps } from "./LineChart";
export type { ChartBand, ChartPointInput, ChartReference, ChartSeriesInput, SeriesSlot } from "./lineChartModel";
export { MINIMUM_REASON_CHARACTERS, ReasonDialog, reasonLength, type ReasonDialogProps } from "./ReasonDialog";
export { Stage, type StagePicture, type StageProps } from "./Stage";
export { Sparkline, StatTile, type StatTileProps } from "./StatTile";
export {
  AddedBadge,
  OriginNote,
  ProgressStrip,
  ResumePanel,
  StepCard,
  StepGlyph,
  StepList,
  StepRow,
  stepStateLabel,
  type AddedStepView,
  type ProgressSection,
  type RecordedValue,
  type ResumePanelProps,
  type StepCardProps,
  type StepNoteSource,
  type StepNoteView,
  type StepRowProps,
  type StepVisualState,
} from "./steps";
export { Timer, type TimerProps } from "./Timer";
export { formatDuration, timerView, type TimerPhase, type TimerView } from "./timerModel";
