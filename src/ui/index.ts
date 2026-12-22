/**
 * Interface primitives. Each is a typed React component styled only by classes from src/styles.
 * The gallery at #/gallery shows every one in every state.
 */
export { AppShell, DEFAULT_NAVIGATION, type AppShellProps, type NavigationItem, type RouteKey } from "./AppShell";
export { Button, IconButton, type ButtonProps, type ButtonSize, type ButtonVariant, type IconButtonProps } from "./Button";
export { MarkerShape, SeriesKey, SERIES_PATTERNS, SERIES_SHAPES } from "./chartMarks";
export {
  Callout,
  EmptyState,
  InlineFlag,
  StatusBadge,
  UnofficialNotice,
  UNOFFICIAL_NOTICE,
  severityTone,
  toneIcon,
  type MessageTone,
  type StatusTone,
} from "./feedback";
export { AddedFieldMark, NumberField, ReadingGroup, SegmentedChoice, TextField, Toggle, type ChoiceOption, type FieldMarkView, type NumberFieldProps, type TextFieldProps } from "./fields";
export * from "./icons";
export { LineChart, type LineChartProps } from "./LineChart";
export type { ChartBand, ChartPointInput, ChartReference, ChartSeriesInput, SeriesSlot } from "./lineChartModel";
export { ConfirmDialog, DialogFrame, MINIMUM_REASON_CHARACTERS, ReasonDialog, reasonLength, type ConfirmDialogProps, type ReasonDialogProps } from "./ReasonDialog";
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
