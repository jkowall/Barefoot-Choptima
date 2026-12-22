import type { ReactNode, SVGProps } from "react";

/**
 * The icon set, drawn as inline SVG on a 24 unit grid with a 1.75 unit stroke in currentColor.
 * No icon font and no external asset. Icons are decorative (aria-hidden): the control or label
 * beside each one carries its name.
 */
export type IconProps = Omit<SVGProps<SVGSVGElement>, "children">;

function Icon({ children, ...props }: IconProps & { readonly children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      className="bf-icon"
      fill="none"
      focusable="false"
      height="24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
      width="24"
      {...props}
    >
      {children}
    </svg>
  );
}

/* Navigation. */

/** Today: the sun on the horizon. */
export function TodayIcon(props: IconProps) {
  return <Icon {...props}><path d="M3 17h18" /><path d="M7 17a5 5 0 0 1 10 0" /><path d="M12 6.5V8.5M5.6 9.6l1.4 1.4M18.4 9.6 17 11M3 20.5h18" /></Icon>;
}

/** Run a checklist: a clipboard with a check. */
export function RunIcon(props: IconProps) {
  return <Icon {...props}><path d="M9 4h6v2.5H9z" /><path d="M9 5H6.5A1.5 1.5 0 0 0 5 6.5v13A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 17.5 5H15" /><path d="m8.5 13.5 2.5 2.5 4.5-5" /></Icon>;
}

/** Oxygen cells: a sensor face with its contact pins. */
export function CellIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="11" r="6.5" /><circle cx="12" cy="11" r="2.5" /><path d="M9 17.5V21M12 17.5V21M15 17.5V21" /></Icon>;
}

/** Status dashboard: a line over a baseline. */
export function StatusIcon(props: IconProps) {
  return <Icon {...props}><path d="M4 4v16h16" /><path d="m7.5 14.5 3.5-4 3 2.5 5-6" /></Icon>;
}

/** History: a clock with a return arrow. */
export function HistoryIcon(props: IconProps) {
  return <Icon {...props}><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" /><path d="M4 4.5v3.5h3.5" /><path d="M12 8v4.5l3 1.75" /></Icon>;
}

/** Settings: three sliders. Not a cog or a sun, which beside a theme switch reads as brightness. */
export function SettingsIcon(props: IconProps) {
  return <Icon {...props}><path d="M4 6h3M11 6h9M4 12h9M17 12h3M4 18h2M10 18h10" /><circle cx="9" cy="6" r="2" /><circle cx="15" cy="12" r="2" /><circle cx="8" cy="18" r="2" /></Icon>;
}

/** The other apps: a grid of nine dots. */
export function AppsIcon(props: IconProps) {
  return <Icon {...props}><g fill="currentColor" stroke="none">{[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => <circle cx={x} cy={y} key={`${String(x)}-${String(y)}`} r="2" />))}</g></Icon>;
}

/** A diver with no name given: head and shoulders. */
export function PersonIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="8.5" r="3.75" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></Icon>;
}

/** Sync between devices: two arrows, one each way. */
export function SyncIcon(props: IconProps) {
  return <Icon {...props}><path d="M4 9h15M15.5 5.5 19 9l-3.5 3.5" /><path d="M20 16H5M8.5 12.5 5 16l3.5 3.5" /></Icon>;
}

/** The user guide: an open book. */
export function GuideIcon(props: IconProps) {
  return <Icon {...props}><path d="M12 6.5C10 5 7 4.5 3.5 4.75v13.5C7 18 10 18.5 12 20c2-1.5 5-2 8.5-1.75V4.75C17 4.5 14 5 12 6.5z" /><path d="M12 6.5V20" /></Icon>;
}

/** Every step of a list: rows with their marks. */
export function ListIcon(props: IconProps) {
  return <Icon {...props}><path d="M10 6h10M10 12h10M10 18h10" /><path d="M4 6h1.5M4 12h1.5M4 18h1.5" strokeWidth="2.5" /></Icon>;
}

/** The interactive 3D model: a cube. */
export function ModelIcon(props: IconProps) {
  return <Icon {...props}><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></Icon>;
}

/** Shows the model larger: arrows out to two corners. */
export function EnlargeIcon(props: IconProps) {
  return <Icon {...props}><path d="M14 4h6v6M10 20H4v-6" /><path d="m20 4-6.5 6.5M4 20l6.5-6.5" /></Icon>;
}

/** Shows it small again: the arrows back in. */
export function ShrinkIcon(props: IconProps) {
  return <Icon {...props}><path d="M19.5 10.5h-6v-6M4.5 13.5h6v6" /><path d="m13.5 10.5 6.5-6.5M10.5 13.5 4 20" /></Icon>;
}

/* States. Each state has its own shape so it reads without color. */

/** Pending: an open circle. */
export function PendingIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="12" r="7.5" /></Icon>;
}

/** Active: a target, ring and center. */
export function ActiveIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" /></Icon>;
}

/** Confirmed: a check. */
export function CheckIcon(props: IconProps) {
  return <Icon {...props}><path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>;
}

/** Skipped: a forward jump past a bar. */
export function SkipIcon(props: IconProps) {
  return <Icon {...props}><path d="M5 7l6.5 5L5 17z" /><path d="M12.5 7l6.5 5-6.5 5" /><path d="M20 6v12" /></Icon>;
}

/** Stale, redo: a circular arrow. */
export function RedoIcon(props: IconProps) {
  return <Icon {...props}><path d="M19 12a7 7 0 1 1-2.05-4.95" /><path d="M19.5 4.5V9H15" /></Icon>;
}

/** Information: a circle with an i. */
export function InfoIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5" /><circle cx="12" cy="7.75" r="1" fill="currentColor" stroke="none" /></Icon>;
}

/** Caution: a triangle with an exclamation mark. */
export function CautionIcon(props: IconProps) {
  return <Icon {...props}><path d="M12 3.5 21.5 20h-19z" /><path d="M12 10v4.5" /><circle cx="12" cy="17.25" r="1" fill="currentColor" stroke="none" /></Icon>;
}

/** Alert, failed, or out of range: an octagon with an exclamation mark. */
export function AlertIcon(props: IconProps) {
  return <Icon {...props}><path d="M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z" /><path d="M12 7.5v5.5" /><circle cx="12" cy="16.25" r="1" fill="currentColor" stroke="none" /></Icon>;
}

/** Override: a hand stop over a clock face. */
export function OverrideIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12" /><path d="M6 18 18 6" /></Icon>;
}

/* Objects and actions. */

/** Timer: a stopwatch. */
export function TimerIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="13.5" r="7" /><path d="M10 3h4M12 3v3.5M12 13.5V10M18 7.5l1.5-1.5" /></Icon>;
}

export function ChevronRightIcon(props: IconProps) {
  return <Icon {...props}><path d="m9.5 5.5 6.5 6.5-6.5 6.5" /></Icon>;
}

export function ChevronLeftIcon(props: IconProps) {
  return <Icon {...props}><path d="m14.5 5.5-6.5 6.5 6.5 6.5" /></Icon>;
}

export function CloseIcon(props: IconProps) {
  return <Icon {...props}><path d="M6 6l12 12M18 6 6 18" /></Icon>;
}

export function PlusIcon(props: IconProps) {
  return <Icon {...props}><path d="M12 5v14M5 12h14" /></Icon>;
}

/** Add a note: a pencil over a line. */
export function NoteIcon(props: IconProps) {
  return <Icon {...props}><path d="M4 20h16" /><path d="M14.5 5.5l3 3L9 17H6v-3z" /></Icon>;
}

/** Remove or delete: a bin. */
export function DeleteIcon(props: IconProps) {
  return <Icon {...props}><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" /><path d="M10.5 11v5M13.5 11v5" /></Icon>;
}

/** Opens in another tab or app. */
export function ExternalIcon(props: IconProps) {
  return <Icon {...props}><path d="M13.5 4.5H19.5V10.5" /><path d="M19.5 4.5 11 13" /><path d="M17 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18.5v-10A1.5 1.5 0 0 1 5.5 7H10" /></Icon>;
}

/** Official document: a page with a folded corner. */
export function DocumentIcon(props: IconProps) {
  return <Icon {...props}><path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8z" /><path d="M14 3.5V8h4.5" /><path d="M8.5 12.5h7M8.5 16h5" /></Icon>;
}

/** A chart view. */
export function ChartIcon(props: IconProps) {
  return <Icon {...props}><path d="M4 19.5h16" /><path d="m5 15 4.5-5 3.5 3 6-7" /></Icon>;
}

/** A table view. */
export function TableIcon(props: IconProps) {
  return <Icon {...props}><rect height="15" rx="1.5" width="17" x="3.5" y="4.5" /><path d="M3.5 9.5h17M3.5 14.5h17M10 9.5v10" /></Icon>;
}

/** Battery voltage. */
export function BatteryIcon(props: IconProps) {
  return <Icon {...props}><rect height="10" rx="1.5" width="16" x="2.5" y="7" /><path d="M21 10.5v3" /><path d="M6 10v4M9.5 10v4" /></Icon>;
}

/** Pressure: a gauge. */
export function GaugeIcon(props: IconProps) {
  return <Icon {...props}><path d="M4.5 17a8 8 0 1 1 15 0" /><path d="m12 14 3.5-5" /><circle cx="12" cy="14.5" r="1.25" fill="currentColor" stroke="none" /></Icon>;
}

/** Scrubber: a canister. */
export function ScrubberIcon(props: IconProps) {
  return <Icon {...props}><ellipse cx="12" cy="5.5" rx="6" ry="2" /><path d="M6 5.5v13c0 1.1 2.7 2 6 2s6-.9 6-2v-13" /><path d="M6 12c0 1.1 2.7 2 6 2s6-.9 6-2" /></Icon>;
}

/** Dives: a descending trace. */
export function DiveIcon(props: IconProps) {
  return <Icon {...props}><path d="M3 5h4l3 9h4l3-9h4" /><path d="M3 19.5h18" /></Icon>;
}

/** Minimum reached: a finish flag. Deliberately not a check, which only a diver's completion earns. */
export function FlagIcon(props: IconProps) {
  return <Icon {...props}><path d="M6 21V3.5" /><path d="M6 4h11l-2.5 4 2.5 4H6" /></Icon>;
}

/** Awaiting re-verification after an idle gap: an hourglass. */
export function HourglassIcon(props: IconProps) {
  return <Icon {...props}><path d="M7 3h10M7 21h10" /><path d="M8 3v2.5a4 4 0 0 0 1.6 3.2L12 12l2.4-3.3A4 4 0 0 0 16 5.5V3" /><path d="M8 21v-2.5a4 4 0 0 1 1.6-3.2L12 12l2.4 3.3a4 4 0 0 1 1.6 3.2V21" /></Icon>;
}

/** A step this app added: a tag, for where a step comes from. */
export function TagIcon(props: IconProps) {
  return <Icon {...props}><path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1a1 1 0 0 1 .7.3l7.4 7.4a1 1 0 0 1 0 1.4l-8.1 8.1a1 1 0 0 1-1.4 0l-7.4-7.4a1 1 0 0 1-.3-.7z" /><circle cx="8" cy="8" r="1.5" /></Icon>;
}
