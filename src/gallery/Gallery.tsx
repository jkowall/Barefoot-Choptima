import { type ReactNode, useEffect, useState } from "react";
import "../styles/gallery.css";
import { applyTheme, type AppliedTheme } from "../platform/theme";
import {
  AddedBadge,
  AppShell,
  BatteryIcon,
  Button,
  Callout,
  CellIcon,
  ConfirmDialog,
  DeleteIcon,
  DiveIcon,
  DocumentIcon,
  EmptyState,
  FlagIcon,
  GaugeIcon,
  HourglassIcon,
  IconButton,
  InlineFlag,
  LineChart,
  NoteIcon,
  NumberField,
  PlusIcon,
  ReasonDialog,
  RedoIcon,
  ResumePanel,
  ScrubberIcon,
  SegmentedChoice,
  SettingsIcon,
  severityTone,
  SkipIcon,
  Stage,
  StatTile,
  StatusBadge,
  StatusIcon,
  StepCard,
  StepList,
  StepRow,
  TextField,
  Timer,
  TimerIcon,
  Toggle,
  UnofficialNotice,
} from "../ui";
import * as icons from "../ui/icons";
import { unitStill } from "../app/stills";
import { STAGE } from "../app/words";
import type { MessageSeverity } from "../engine/cells/messages";
import { ADDED_FIELD, ADDED_STEP, BATTERY_SERIES, BUILD_TIMES, LONG_NOTE, SHORT_NOTE, GALLERY_NOW, OXYGEN_SERIES, RATIO_SERIES, shortStamp, SINGLE_POINT_SERIES, trend } from "./mockData";

const SECTIONS = [
  ["foundations", "Foundations"],
  ["buttons", "Buttons"],
  ["fields", "Fields"],
  ["steps", "Step card"],
  ["notes", "Notes and added steps"],
  ["overview", "Step rows"],
  ["resume", "Resume and recheck"],
  ["timer", "Timer"],
  ["feedback", "Messages"],
  ["dialog", "Dialogs"],
  ["charts", "Charts"],
  ["tiles", "Stat tiles"],
  ["icons", "Icons"],
] as const;

/**
 * The component gallery: every primitive in every state, with mock data. Loaded lazily at
 * #/gallery. It is a review surface for the owner, not a screen of the app.
 */
export default function Gallery() {
  const [theme, setTheme] = useState<AppliedTheme>("dark");
  useEffect(() => {
    applyTheme(theme);
    return () => applyTheme("dark");
  }, [theme]);

  return (
    <AppShell
      active="status"
      footer={<GalleryFooter />}
      onNavigate={(_route, event) => event.preventDefault()}
      stage="narrow"
    >
      <Stage illustration={STAGE.illustration} picture={unitStill("gen2")} size="band" title="Component gallery" />
      <div className="bf-gallery bf-screen">
        <header className="bf-gallery__intro">
          <p className="bf-gallery__lede">
            Every interface primitive in every state. <strong>All values on this page are mock data</strong>: they are not readings, thresholds, or manufacturer values.
          </p>
          <div className="bf-gallery__controls">
            <SegmentedChoice
              hint="The light theme is a token preview; its full screen review is phase 2."
              label="Theme"
              onChange={setTheme}
              options={[{ value: "dark", label: "Dark" }, { value: "light-hc", label: "Sunlight (preview)" }]}
              value={theme}
            />
          </div>
          <nav aria-label="Gallery sections" className="bf-gallery__toc">
            {SECTIONS.map(([id, label]) => <a href={`#${id}`} key={id} onClick={(event) => { event.preventDefault(); document.getElementById(id)?.scrollIntoView(); }}>{label}</a>)}
          </nav>
        </header>
        <Foundations />
        <Buttons />
        <Fields />
        <Steps />
        <Notes />
        <Overview />
        <Resume />
        <Timers />
        <Feedback />
        <Dialogs />
        <Charts />
        <Tiles />
        <Icons />
      </div>
    </AppShell>
  );
}

function GalleryFooter() {
  return (
    <div className="bf-gallery__footer">
      <UnofficialNotice variant="compact" />
      <span className="bf-reading">Version {__APP_VERSION__}</span>
    </div>
  );
}

function Section({ id, title, children, description }: { readonly id: string; readonly title: string; readonly description?: ReactNode; readonly children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="bf-gallery__section" data-gallery-section={id} id={id}>
      <header className="bf-gallery__section-header">
        <h2 id={`${id}-title`}>{title}</h2>
        {description && <p>{description}</p>}
      </header>
      {children}
    </section>
  );
}

function Specimen({ label, children, wide }: { readonly label: string; readonly children: ReactNode; readonly wide?: boolean }) {
  return (
    <div className={`bf-gallery__specimen${wide ? " bf-gallery__specimen--wide" : ""}`}>
      <p className="bf-gallery__label">{label}</p>
      {children}
    </div>
  );
}

/* Foundations: palette and type. */

const SWATCHES: readonly { readonly group: string; readonly items: readonly (readonly [string, string, string])[] }[] = [
  { group: "Surfaces", items: [["bg", "Background", "Page"], ["surface-1", "Surface 1", "Cards, bars"], ["surface-2", "Surface 2", "Readouts"], ["surface-3", "Surface 3", "Selected"], ["line", "Line", "Hairlines"], ["line-strong", "Line strong", "Control edges"]] },
  { group: "Text", items: [["text", "Text", "Primary"], ["text-muted", "Muted", "Secondary"], ["text-faint", "Faint", "Tertiary"]] },
  { group: "Meaning", items: [["accent", "Gold", "Active, timers, primary action"], ["safe", "Green", "The diver confirmed it"], ["caution", "Violet", "Caution"], ["danger", "Red", "Failed, out of range"], ["brand-red", "Ribbon red", "Brand chrome only"]] },
  { group: "Chart series", items: [["series-1", "Series 1", "Circle, solid"], ["series-2", "Series 2", "Square, dashed"], ["series-3", "Series 3", "Triangle, dotted"], ["series-4", "Series 4", "Diamond, dash-dot"]] },
];

function Foundations() {
  return (
    <Section description="Near-black surfaces with a little of the stage's green, cream type from the logo's lettering, gold from its engraving, and the ribbon red kept for the brand. Color meaning is a safety rule; every state also carries a shape and a word." id="foundations" title="Foundations">
      <div className="bf-gallery__swatches">
        {SWATCHES.map((group) => (
          <div className="bf-gallery__swatch-group" key={group.group}>
            <h3>{group.group}</h3>
            <ul>
              {group.items.map(([token, name, use]) => (
                <li className="bf-gallery__swatch" key={token}>
                  <span aria-hidden="true" className={`bf-gallery__chip bf-gallery__chip--${token}`} />
                  <span className="bf-gallery__swatch-text"><strong>{name}</strong><span>{use}</span><code>--bf-{token}</code></span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="bf-gallery__type">
        <Specimen label="Display, Jost 500: step actions and headings">
          <p className="bf-gallery__type-step">Fill the oxygen cylinder and analyze it</p>
          <p className="bf-gallery__type-h2">Section heading, 22 px</p>
        </Specimen>
        <Specimen label="Body, IBM Plex Sans 400 and 600">
          <p className="bf-gallery__type-body">Detail text sits at 18 px in the step card and 16 px elsewhere, with lines held under about 70 characters. <strong>Semibold marks what matters.</strong></p>
        </Specimen>
        <Specimen label="Readings and timers, IBM Plex Sans 600 with tabular figures">
          <p className="bf-gallery__type-reading"><span>10.6 mV</span><span>196 bar</span><span>2:14</span></p>
        </Specimen>
      </div>
    </Section>
  );
}

/* Buttons. */

function Buttons() {
  return (
    <Section description="Gold is the one action that moves the diver forward. No button is ever red: removal is a neutral outline with the delete icon, and the confirmation that follows carries the weight. Unavailable controls are dashed and faint, so a disabled primary never reads as gold." id="buttons" title="Buttons">
      <div className="bf-gallery__grid">
        <Specimen label="Primary, large (60 px)">
          <Button size="large" variant="primary">Complete step 12</Button>
        </Specimen>
        <Specimen label="Primary">
          <Button icon={<TimerIcon />} variant="primary">Start timer</Button>
        </Specimen>
        <Specimen label="Secondary">
          <Button icon={<SkipIcon />} variant="secondary">Skip with a reason</Button>
        </Specimen>
        <Specimen label="Quiet">
          <Button icon={<NoteIcon />} variant="quiet">Add a note</Button>
        </Specimen>
        <Specimen label="Destructive outline">
          <Button icon={<DeleteIcon />} variant="destructive">Delete this run</Button>
        </Specimen>
        <Specimen label="Primary, unavailable">
          <Button disabled size="large" variant="primary">Available at 3:00</Button>
        </Specimen>
        <Specimen label="Secondary, unavailable">
          <Button disabled variant="secondary">Reopen</Button>
        </Specimen>
        <Specimen label="Icon buttons (48 px; 44 px with a mouse)">
          <div className="bf-gallery__row">
            <IconButton icon={<SettingsIcon />} label="Settings" />
            <IconButton icon={<PlusIcon />} label="Add a cell" />
            <IconButton icon={<DocumentIcon />} label="Official checklist" variant="quiet" />
          </div>
        </Specimen>
      </div>
    </Section>
  );
}

/* Fields. */

function Fields() {
  const [air, setAir] = useState("10.6");
  const [low, setLow] = useState("7.9");
  const [blank, setBlank] = useState("");
  const [note, setNote] = useState("Loop hoses swapped from the spare set.");
  const [sorb, setSorb] = useState<"fresh" | "partial" | undefined>(undefined);
  const [unit, setUnit] = useState<"bar" | "psi" | "kpa">("bar");
  const [slow, setSlow] = useState(true);
  const [sound, setSound] = useState(false);
  return (
    <Section description="A reading is a text field with a decimal keypad, so what is typed is what is stored. A value outside its range is flagged at once and still recorded." id="fields" title="Fields">
      <div className="bf-gallery__grid bf-gallery__grid--fields">
        <Specimen label="Number, empty and required">
          <NumberField hint="Expected 8.0 to 13.0 mV (mock)" label="Cell 1 in air" onChange={setBlank} required unit="mV" unitName="millivolts" value={blank} />
        </Specimen>
        <Specimen label="Number, typed, in range">
          <NumberField hint="Expected 8.0 to 13.0 mV (mock)" label="Cell 2 in air" onChange={setAir} unit="mV" unitName="millivolts" value={air} />
        </Specimen>
        <Specimen label="Number, a field this app added">
          <NumberField label="Cell 3H in air" mark={ADDED_FIELD} onChange={() => undefined} unit="mV" unitName="millivolts" value="" />
        </Specimen>
        <Specimen label="Number, outside its expected range">
          <NumberField
            flag={<InlineFlag tone="alert">Below the expected 8.0 to 13.0 mV (app default, mock). Recorded as typed.</InlineFlag>}
            label="Cell 3C in air"
            onChange={setLow}
            unit="mV"
            unitName="millivolts"
            value={low}
          />
        </Specimen>
        <Specimen label="Number, unavailable">
          <NumberField disabled hint="Shown when the step applies" label="Bailout pressure" unit="bar" value="" />
        </Specimen>
        <Specimen label="Text, with a count">
          <TextField label="Note" maxLength={200} multiline onChange={setNote} value={note} />
        </Specimen>
        <Specimen label="Text, with an error">
          <TextField error={<InlineFlag tone="alert">Enter the serial as printed on the label.</InlineFlag>} label="Unit serial" onChange={() => undefined} value="" />
        </Specimen>
        <Specimen label="Segmented choice, nothing chosen yet">
          <SegmentedChoice label="Absorbent" onChange={setSorb} options={[{ value: "fresh", label: "Fresh fill" }, { value: "partial", label: "Partly used" }]} value={sorb} />
        </Specimen>
        <Specimen label="Segmented choice, a choice needed (caution, never red: nothing failed)">
          <SegmentedChoice
            hint="New runs use it."
            label="Unit generation"
            message={<InlineFlag tone="caution">Choose one to continue.</InlineFlag>}
            options={[{ value: "gen1", label: "First generation" }, { value: "gen2", label: "Second generation" }]}
            value={undefined}
          />
        </Specimen>
        <Specimen label="Segmented choice, chosen, one option unavailable">
          <SegmentedChoice
            hint="Changing the unit never converts what was recorded."
            label="Pressure unit"
            onChange={setUnit}
            options={[{ value: "bar", label: "bar" }, { value: "psi", label: "psi" }, { value: "kpa", label: "kPa", disabled: true }]}
            value={unit}
          />
        </Specimen>
        <Specimen label="Toggles">
          <div>
            <Toggle checked={slow} description="Mark a cell that took longer than the others to settle." label="Slow to respond" onChange={setSlow} />
            <Toggle checked={sound} description="Plays when a timer reaches its minimum." label="Sound" onChange={setSound} />
          </div>
        </Specimen>
      </div>
    </Section>
  );
}

/* Step card. */

function Steps() {
  const [o2, setO2] = useState("51.4");
  const [o2b, setO2b] = useState("44.6");
  return (
    <Section description="One step in focus: the official step number, the action in large type, detail, fields, timer, and the primary action within thumb reach. Each state changes the badge word and icon and the rule style, as well as the color." id="steps" title="Step card">
      <div className="bf-gallery__steps">
        <StepCard
          action="Flush the loop with oxygen and read each cell"
          detail={<p>Hold the flush until the readings settle, then type each value as the handset shows it. <strong>Do not round.</strong></p>}
          listTitle="Assembly"
          officialNumber={23}
          position={{ index: 23, total: 41 }}
          primaryAction={<Button size="large" variant="primary">Complete step 23</Button>}
          secondaryActions={<><Button icon={<SkipIcon />} variant="secondary">Skip</Button><Button icon={<NoteIcon />} variant="quiet">Note</Button></>}
          sectionTitle="Cell check"
          state="active"
        >
          <NumberField label="Cell 1 in oxygen" onChange={setO2} unit="mV" unitName="millivolts" value={o2} />
          <NumberField flag={<InlineFlag tone="alert">Below the expected 47.5 to 62.0 mV (mock).</InlineFlag>} label="Cell 3C in oxygen" onChange={setO2b} unit="mV" unitName="millivolts" value={o2b} />
        </StepCard>
        <div className="bf-gallery__step-states">
          <StepCard action="Check the loop hoses for cuts and wear" listTitle="Assembly" officialNumber={24} position={{ index: 24, total: 41 }} primaryAction={<Button size="large" variant="primary">Complete step 24</Button>} sectionTitle="Loop" state="pending" />
          <StepCard
            action="Read the external battery"
            completedAt="09:14"
            listTitle="Assembly"
            officialNumber={8}
            recorded={[{ label: "External battery", value: "9.22 V" }, { label: "Internal battery", value: "6.16 V" }]}
            secondaryActions={<Button icon={<RedoIcon />} variant="secondary">Reopen to correct</Button>}
            sectionTitle="Electronics"
            state="completed"
          />
          <StepCard
            action="Fit the bailout regulator"
            listTitle="Preflight"
            officialNumber={null}
            secondaryActions={<Button icon={<RedoIcon />} variant="secondary">Reopen</Button>}
            skippedReason="Diving the shore site today, no bailout stage planned."
            state="skipped"
          />
          <StepCard
            action="Confirm the scrubber fill"
            listTitle="Assembly"
            officialNumber={15}
            primaryAction={<Button size="large" variant="primary">Redo step 15</Button>}
            recorded={[{ label: "Absorbent", value: "Fresh fill" }]}
            sectionTitle="Scrubber"
            staleNote={<Callout title="An earlier answer changed after this step was completed" tone="caution">Step 12 was reopened at 09:31. Redo this step so its record matches.</Callout>}
            state="stale"
          />
          <ReverifyCard />
        </div>
      </div>
    </Section>
  );
}

/** A completed step awaiting re-verification after an idle gap (engine.md section 8). */
function ReverifyCard() {
  return (
    <StepCard
      action="Close the loop and seal the mouthpiece"
      completedAt="08:52"
      listTitle="Assembly"
      officialNumber={31}
      primaryAction={<Button size="large" variant="primary">Confirm step 31 again</Button>}
      recorded={[{ label: "Mouthpiece", value: "Closed" }]}
      reverifyLabel="Confirm now"
      reverifyText="The mouthpiece is still closed and the loop has not been opened since (mock re-verification text)."
      secondaryActions={<Button icon={<RedoIcon />} variant="secondary">Reopen to redo</Button>}
      sectionTitle="Loop"
      state="reverify"
    />
  );
}

/* Step notes and added steps. */

function Notes() {
  return (
    <Section
      description="A step may carry a note on why it matters. The Why control opens it in place, under the detail, far from the action that completes the step. Neutral treatment: no state color, no warning or check glyph, no hover, no popover. Opening it changes nothing about the step. A step with no note shows no control. Notes and links here are mock placeholders."
      id="notes"
      title="Notes and added steps"
    >
      <div className="bf-gallery__step-states">
        <Specimen label="Note, closed">
          <StepCard
            action="Calibrate the cells"
            listTitle="Assembly"
            note={SHORT_NOTE}
            officialNumber={12}
            position={{ index: 12, total: 41 }}
            primaryAction={<Button size="large" variant="primary">Complete step 12</Button>}
            sectionTitle="Electronics"
            state="active"
          />
        </Specimen>
        <Specimen label="Note, open">
          <StepCard
            action="Calibrate the cells"
            listTitle="Assembly"
            note={SHORT_NOTE}
            noteOpen
            officialNumber={12}
            position={{ index: 12, total: 41 }}
            primaryAction={<Button size="large" variant="primary">Complete step 12</Button>}
            sectionTitle="Electronics"
            state="active"
          />
        </Specimen>
        <Specimen label="Long note with three sources, open">
          <StepCard
            action="Calibrate the cells"
            completedAt="08:31"
            listTitle="Assembly"
            note={LONG_NOTE}
            noteOpen
            officialNumber={12}
            recorded={[{ label: "Calibrated", value: "Yes, 08:30" }]}
            secondaryActions={<Button icon={<RedoIcon />} variant="secondary">Reopen to correct</Button>}
            sectionTitle="Electronics"
            state="completed"
          />
        </Specimen>
        <Specimen label="No note: no control">
          <StepCard action="Check the loop hoses for cuts and wear" listTitle="Assembly" officialNumber={24} position={{ index: 24, total: 41 }} primaryAction={<Button size="large" variant="primary">Complete step 24</Button>} sectionTitle="Loop" state="pending" />
        </Specimen>
        <Specimen label="A step this app added">
          <StepCard
            action="Power the handset down"
            added={ADDED_STEP}
            listTitle="Post Dive"
            officialNumber={null}
            primaryAction={<Button size="large" variant="primary">Complete this step</Button>}
            state="active"
          />
        </Specimen>
      </div>
    </Section>
  );
}

/* Resume after a gap. */

function Resume() {
  return (
    <Section
      description="After the run sits idle past the diver's threshold, the engine holds it until each marked step is confirmed again or reopened. The panel says how long it sat and how many steps await. Mock data."
      id="resume"
      title="Resume and recheck"
    >
      <div className="bf-gallery__steps">
        <ResumePanel
          actions={<><Button size="large" variant="primary">Recheck 3 steps</Button><Button variant="secondary">Abandon the run</Button></>}
          awaiting={3}
          awaitingLabel="Steps to recheck"
          gap="2 h 41 min"
          gapLabel="Sat idle"
          title="Run resumed after a gap"
        >
          <p>Confirm each step again, or reopen it to redo it. Nothing else can be recorded until all three are done (mock).</p>
        </ResumePanel>
        <ReverifyCard />
      </div>
    </Section>
  );
}

function Overview() {
  return (
    <Section description="The overview lists every step with its state. The glyph shape, the word, and the time say the same thing as the color. A step with a note has an icon-only Why button at the end of the row, outside the row's target, and its note opens beneath the row. Values, flags, and skip reasons sit beneath the action line across the full row." id="overview" title="Step rows">
      <div className="bf-gallery__overview">
        <StepList label="Assembly steps (mock)">
          <StepRow action="Read the external battery" officialNumber={8} onOpen={() => undefined} state="completed" summary="9.22 V" time="09:14" />
          <StepRow action="Read each cell in air" flag={<InlineFlag tone="alert">Cell 3C below 8.0 mV (mock)</InlineFlag>} officialNumber={9} onOpen={() => undefined} state="completed" summary="10.6 · 11.0 · 7.9 · 10.8 mV" time="09:17" />
          <StepRow action="Fit the bailout regulator" officialNumber={null} onOpen={() => undefined} state="skipped" summary="No bailout stage planned" />
          <StepRow action="Calibrate the cells" note={SHORT_NOTE} officialNumber={12} onOpen={() => undefined} state="completed" summary="Yes, 08:30" time="08:31" />
          <StepRow action="Confirm the scrubber fill" officialNumber={15} onOpen={() => undefined} state="stale" summary="Step 12 changed after this was done" time="09:22" />
          <StepRow action="Flush the loop with oxygen and read each cell" note={LONG_NOTE} noteOpen officialNumber={23} onOpen={() => undefined} state="active" />
          <StepRow action="Check the loop hoses for cuts and wear" officialNumber={24} onOpen={() => undefined} state="pending" />
          <StepRow action="Positive pressure test, hold for the minimum" officialNumber={25} onOpen={() => undefined} state="pending" />
          <StepRow action="Close the loop and seal the mouthpiece" officialNumber={31} onOpen={() => undefined} state="reverify" summary="Closed" time="08:52" />
          <StepRow action="Power the handset down" added={ADDED_STEP} officialNumber={null} onOpen={() => undefined} state="pending" />
        </StepList>
      </div>
    </Section>
  );
}

/* Timer. */

function LiveTimer() {
  const [startedAt, setStartedAt] = useState<number | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === undefined) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [startedAt]);
  return (
    <Timer
      actions={startedAt === undefined
        ? <Button icon={<TimerIcon />} onClick={() => { const t = Date.now(); setNow(t); setStartedAt(t); }} variant="primary">Start a 10 second timer</Button>
        : <Button onClick={() => setStartedAt(undefined)} variant="secondary">Reset</Button>}
      label="Try it"
      minimumSeconds={10}
      now={now}
      startedAt={startedAt}
    />
  );
}

function Timers() {
  const started = GALLERY_NOW - 46_000;
  return (
    <Section description="Time remaining to the minimum, then time past it. Reaching the minimum keeps the timer gold: the badge gains a flag and the words, the count gains a plus sign, the caption changes, the border gets heavier, and the track's end mark shows a flag. Green and the check appear only once the diver completes the step." id="timer" title="Timer">
      <div className="bf-gallery__grid bf-gallery__grid--timers">
        <Specimen label="Not started">
          <Timer actions={<Button icon={<TimerIcon />} variant="primary">Start timer</Button>} label="Oxygen-control check" minimumSeconds={180} now={GALLERY_NOW} />
        </Specimen>
        <Specimen label="Running, before the minimum">
          <Timer actions={<Button variant="secondary">Finish early with a reason</Button>} label="Oxygen-control check" minimumSeconds={180} now={GALLERY_NOW} startedAt={started} />
        </Specimen>
        <Specimen label="Minimum reached, still running">
          <Timer label="Oxygen-control check" minimumSeconds={180} now={GALLERY_NOW} startedAt={GALLERY_NOW - 221_000} />
        </Specimen>
        <Specimen label="Finished early, with an override">
          <Timer endedAt={GALLERY_NOW - 300_000} label="Negative pressure test" minimumSeconds={120} now={GALLERY_NOW} overrideReason="Loop flooded at the mouthpiece; restarting the build." startedAt={GALLERY_NOW - 395_000} />
        </Specimen>
        <Specimen label="Step completed after the minimum">
          <Timer endedAt={GALLERY_NOW - 30_000} label="Positive pressure test" minimumSeconds={60} now={GALLERY_NOW} startedAt={GALLERY_NOW - 104_000} />
        </Specimen>
        <Specimen label="Live">
          <LiveTimer />
        </Specimen>
      </div>
    </Section>
  );
}

/* Messages. */

/**
 * Mock cell messages with the severity the wording module gives each kind. The tone always comes
 * from severityTone(); the gallery never picks one. Every flag on a cell is an alert.
 */
const CELL_MESSAGES: readonly { readonly severity: MessageSeverity; readonly kind: string; readonly text: string }[] = [
  { severity: "alert", kind: "Linearity flag", text: "Possible current limiting: Cell 3C. Measured 8.1% from the others; threshold 6% (mock)." },
  { severity: "alert", kind: "Slow cell", text: "Possible slow cell: Cell 2 took longer to settle than the others (mock)." },
  { severity: "alert", kind: "Expired cell", text: "Cell 3C expired on 1 Dec 2026 (mock)." },
  { severity: "caution", kind: "Close expiry", text: "Cell 1 expires in 21 days (mock)." },
  { severity: "note", kind: "Clean result", text: "No flag up to 1.0 bar. Thresholds: 6% between cells, 10% from expected (mock)." },
];

function Feedback() {
  return (
    <Section description="Badges, flags, and callouts share one vocabulary: an open circle for pending, a target for active, a check for confirmed, a triangle with a dashed edge for caution, and a filled octagon for alert. A cell message's tone comes from its severity through severityTone(); no severity reaches green." id="feedback" title="Messages">
      <div className="bf-gallery__stack">
        <Specimen label="Status badges" wide>
          <div className="bf-gallery__row">
            <StatusBadge tone="pending">Pending</StatusBadge>
            <StatusBadge tone="active">Now</StatusBadge>
            <StatusBadge icon={<FlagIcon />} tone="active">Minimum reached</StatusBadge>
            <StatusBadge tone="confirmed">Done 09:14</StatusBadge>
            <StatusBadge tone="caution">Expires in 21 days</StatusBadge>
            <StatusBadge tone="caution" icon={<SkipIcon />}>Skipped</StatusBadge>
            <StatusBadge tone="caution" icon={<RedoIcon />}>Redo</StatusBadge>
            <StatusBadge tone="caution" icon={<HourglassIcon />}>Recheck</StatusBadge>
            <StatusBadge tone="alert">Out of range</StatusBadge>
            <StatusBadge tone="info">Gen 2</StatusBadge>
            <AddedBadge label="Added by this app" />
            <StatusBadge tone="neutral">Abandoned</StatusBadge>
          </div>
        </Specimen>
        <Specimen label="Cell messages, toned by severity" wide>
          <div className="bf-gallery__flags">
            {CELL_MESSAGES.map((message) => (
              <InlineFlag key={message.kind} tone={severityTone(message.severity)}>
                <strong>{message.kind} ({message.severity}).</strong> {message.text}
              </InlineFlag>
            ))}
          </div>
        </Specimen>
        <div className="bf-gallery__grid bf-gallery__grid--callouts">
          <Callout title="Surface readings cannot rule out a current-limited cell" tone={severityTone("note")}>A standing note, in the words the cell module supplies (placeholder text).</Callout>
          <Callout title="Possible ratio outlier: Cell 3C" tone={severityTone("alert")}>A suspect cell is replaced before diving. Threshold 6% (mock); measured 8.1%.</Callout>
          <Callout actions={<Button variant="secondary">Review the cell</Button>} title="Cell 3C is past its expiry" tone={severityTone("alert")}>Expired on 1 Dec 2026 (mock). Starting a build needs an acknowledgement that is recorded in the run.</Callout>
        </div>
        <p className="bf-gallery__note">A callout on a screen that has just loaded is a note: a screen reader hears the word &ldquo;Alert&rdquo; when it reaches it. Only an alert that appears because of the diver&rsquo;s action is announced at once (the announce prop). See the dialogs below.</p>
        <div className="bf-gallery__grid">
          <Specimen label="Empty state">
            <EmptyState icon={<StatusIcon />} title="No cell readings yet">Each cell&rsquo;s readings appear here after a completed Assembly or Survival list.</EmptyState>
          </Specimen>
          <Specimen label="Unofficial notice">
            <div className="bf-gallery__stack">
              <UnofficialNotice />
              <UnofficialNotice variant="compact" />
            </div>
          </Specimen>
        </div>
      </div>
    </Section>
  );
}

/* Dialog. */

const CONFIRMATIONS = {
  delete: { title: "Delete this run?", body: "The run and its recorded values are removed from this device permanently, and this cannot be undone.", confirm: "Delete the run", tone: "irreversible", icon: true },
  abandon: { title: "Abandon this run?", body: "The run is kept in History, marked abandoned, with every step recorded so far. It cannot be continued.", confirm: "Abandon the run", tone: "irreversible", icon: false },
  acknowledge: { title: "Start with an expired cell?", body: "Cell 3C expired on 1 Dec 2026 (mock). Starting records this acknowledgement, with the time, in the run.", confirm: "Record the acknowledgement", tone: "forward", icon: false },
} as const;

function Dialogs() {
  const [open, setOpen] = useState<"skip" | "override" | "reopen" | undefined>(undefined);
  const [confirming, setConfirming] = useState<keyof typeof CONFIRMATIONS | undefined>(undefined);
  const [last, setLast] = useState<string | undefined>(undefined);
  const close = () => setOpen(undefined);
  const titles = { skip: "Skip step 24", override: "Finish the timer early", reopen: "Reopen step 8" } as const;
  return (
    <Section description="A sheet on phones and a centered dialog on wider screens, sharing one frame. Skip and override need a reason of at least three characters; the reason goes into the run record as written. A confirmation has no reason field, opens on Cancel, and names what confirming does. Deleting a record or abandoning a run cannot be taken back and moves nothing forward, so its confirmation has no gold button: a gold one would be tapped by habit." id="dialog" title="Dialogs">
      <div className="bf-gallery__grid bf-gallery__grid--dialogs">
        <Specimen label="Override, as shown">
          <ReasonDialog
            confirmLabel="Record override and finish"
            description="The minimum is 3:00 and 1:35 has run. Finishing now writes an override to the run log."
            initialReason="Loop flooded at the mouthpiece"
            onCancel={() => undefined}
            onConfirm={() => undefined}
            open
            presentation="inline"
            title="Finish the timer early"
          />
        </Specimen>
        <Specimen label="Irreversible confirmation (delete), as shown: no gold button">
          <ConfirmDialog
            body={CONFIRMATIONS.delete.body}
            confirmIcon={<DeleteIcon />}
            confirmLabel={CONFIRMATIONS.delete.confirm}
            confirmTone="irreversible"
            onCancel={() => undefined}
            onConfirm={() => undefined}
            open
            presentation="inline"
            title={CONFIRMATIONS.delete.title}
          />
        </Specimen>
        <Specimen label="Irreversible confirmation (abandon), as shown: no gold button">
          <ConfirmDialog
            body={CONFIRMATIONS.abandon.body}
            confirmLabel={CONFIRMATIONS.abandon.confirm}
            confirmTone="irreversible"
            onCancel={() => undefined}
            onConfirm={() => undefined}
            open
            presentation="inline"
            title={CONFIRMATIONS.abandon.title}
          />
        </Specimen>
        <Specimen label="Forward confirmation (acknowledgement), as shown">
          <ConfirmDialog
            body={CONFIRMATIONS.acknowledge.body}
            confirmLabel={CONFIRMATIONS.acknowledge.confirm}
            onCancel={() => undefined}
            onConfirm={() => undefined}
            open
            presentation="inline"
            title={CONFIRMATIONS.acknowledge.title}
          />
        </Specimen>
        <Specimen label="Open the real dialogs">
          <div className="bf-gallery__stack">
            <div className="bf-gallery__row">
              <Button icon={<SkipIcon />} onClick={() => setOpen("skip")} variant="secondary">Skip</Button>
              <Button icon={<TimerIcon />} onClick={() => setOpen("override")} variant="secondary">Override</Button>
              <Button icon={<RedoIcon />} onClick={() => setOpen("reopen")} variant="secondary">Reopen</Button>
            </div>
            <div className="bf-gallery__row">
              <Button icon={<DeleteIcon />} onClick={() => setConfirming("delete")} variant="destructive">Delete run</Button>
              <Button onClick={() => setConfirming("abandon")} variant="secondary">Abandon run</Button>
              <Button onClick={() => setConfirming("acknowledge")} variant="secondary">Acknowledge</Button>
            </div>
            <p className="bf-gallery__note" role="status">{last ? `Recorded (mock): ${last}` : "Nothing recorded yet."}</p>
          </div>
        </Specimen>
      </div>
      <ReasonDialog
        confirmLabel={open === "override" ? "Record override and finish" : open === "reopen" ? "Reopen the step" : "Record the skip"}
        description={open === "reopen" ? "The step returns to pending. Its earlier completion stays in the run log." : "The reason is saved in the run record exactly as written."}
        onCancel={close}
        onConfirm={(reason) => { setLast(`${open ? titles[open] : ""}: "${reason}"`); close(); }}
        open={open !== undefined}
        required={open !== "reopen"}
        title={open ? titles[open] : ""}
      />
      <ConfirmDialog
        body={confirming ? CONFIRMATIONS[confirming].body : ""}
        confirmIcon={confirming && CONFIRMATIONS[confirming].icon ? <DeleteIcon /> : undefined}
        confirmLabel={confirming ? CONFIRMATIONS[confirming].confirm : ""}
        confirmTone={confirming ? CONFIRMATIONS[confirming].tone : "forward"}
        onCancel={() => setConfirming(undefined)}
        onConfirm={() => { if (confirming) setLast(`${CONFIRMATIONS[confirming].confirm}`); setConfirming(undefined); }}
        open={confirming !== undefined}
        title={confirming ? CONFIRMATIONS[confirming].title : ""}
      />
    </Section>
  );
}

/* Charts. */

function Charts() {
  return (
    <Section description="Hand-built SVG. Up to four series, told apart by marker shape and line pattern as well as color, with a legend; a readout for the selected time by tap, drag, or keyboard; and a table of the same data. A point outside its range wears the red alert ring." id="charts" title="Charts">
      <div className="bf-gallery__charts">
        <div className="bf-gallery__panel bf-gallery__panel--wide">
          <LineChart flagLegend="Flagged reading (mock)"
            axisLabel="Oxygen reading (mV)"
            description="Four cells over twelve builds; Cell 3C reads low over the last three. Mock data."
            series={OXYGEN_SERIES}
            title="Cell readings in oxygen"
          />
        </div>
        <div className="bf-gallery__panel bf-gallery__panel--wide">
          <LineChart flagLegend="Flagged reading (mock)"
            axisLabel="Oxygen to air ratio"
            band={{ from: 4.5, to: 5.06, label: "Threshold band, 6% (mock)" }}
            description="Cell 2 was replaced after six builds, so its line starts later; one build has no air reading for Cell 1. Mock data."
            reference={{ value: 4.78, label: "Expected 4.78 (mock)" }}
            series={RATIO_SERIES}
            title="Oxygen to air ratio"
          />
        </div>
        <div className="bf-gallery__panel">
          <LineChart flagLegend="Flagged reading (mock)" axisLabel="Battery (V)" description="Two series far enough apart to be named at their ends. Mock data." series={BATTERY_SERIES} title="Battery voltage" />
        </div>
        <div className="bf-gallery__panel">
          <LineChart flagLegend="Flagged reading (mock)" axisLabel="Pressure (bar)" description="A single reading, centered, with a readable scale. Mock data." series={SINGLE_POINT_SERIES} title="Oxygen cylinder pressure" />
        </div>
        <div className="bf-gallery__panel">
          <LineChart flagLegend="Flagged reading (mock)" axisLabel="Ratio" initialView="table" series={RATIO_SERIES.slice(0, 2)} title="Table view" description="The same data as a table, newest first. Mock data." />
        </div>
        <div className="bf-gallery__panel">
          <LineChart flagLegend="Flagged reading (mock)"
            axisLabel="Minutes"
            emptyText={<EmptyState icon={<ScrubberIcon />} title="No scrubber entries yet">Minutes appear here after a completed Assembly that records the absorbent.</EmptyState>}
            series={[{ id: "none", label: "Scrubber", points: [] }]}
            title="Empty chart"
          />
        </div>
      </div>
    </Section>
  );
}

/* Stat tiles. */

function Tiles() {
  const last = BUILD_TIMES[11];
  return (
    <Section description="A label, one value exactly as recorded, when and from which list, and an optional trend or status. Mock data." id="tiles" title="Stat tiles">
      <div className="bf-stat-grid">
        <StatTile context={`${shortStamp(last)} · Assembly`} icon={<CellIcon />} label="Cell 1 in oxygen" trend={trend(OXYGEN_SERIES[0])} trendLabel="Cell 1 oxygen readings, last 12 builds, from 52.1 to 51.4 mV" unit="mV" value="51.4" />
        <StatTile
          context={`${shortStamp(last)} · Assembly`}
          icon={<CellIcon />}
          label="Cell 3C in oxygen"
          status={<StatusBadge tone="alert">Out of range</StatusBadge>}
          trend={trend(OXYGEN_SERIES[2])}
          trendLabel="Cell 3C oxygen readings, last 12 builds, from 50.6 to 44.6 mV; the last three are outside the expected range"
          unit="mV"
          value="44.6"
        />
        <StatTile context={`${shortStamp(last)} · Assembly`} icon={<BatteryIcon />} label="External battery" trend={trend(BATTERY_SERIES[0])} trendLabel="External battery, last 12 builds, from 9.42 to 9.22 V" unit="V" value="9.22" />
        <StatTile context={`${shortStamp(last)} · Preflight`} icon={<GaugeIcon />} label="Oxygen cylinder" unit="bar" value="196" />
        <StatTile context="Since the build on 18 Dec · 3 dives" icon={<ScrubberIcon />} label="Dive time on this fill" status={<StatusBadge tone="info">Fresh fill</StatusBadge>} unit="min" value="142" />
        <StatTile context="Last Assembly 18 Dec, 08:41" icon={<TimerIcon />} label="Since the last build" status={<StatusBadge tone="caution">Older than 24 h</StatusBadge>} value="25 h 0 min" />
        <StatTile context="Post Dive lists, last 90 days" icon={<DiveIcon />} label="Dives" value="31" />
        <StatTile context="Cell 3C: 6 days left (mock)" icon={<CellIcon />} label="Cells due" status={<StatusBadge tone="caution">Expires soon</StatusBadge>} value="1" />
      </div>
    </Section>
  );
}

/* Icons. */

function Icons() {
  const entries = Object.entries(icons).filter(([name]) => name.endsWith("Icon")) as [string, (props: icons.IconProps) => ReactNode][];
  return (
    <Section description="Inline SVG on a 24 unit grid with a 1.75 stroke in the current text color. No icon font and no external files." id="icons" title="Icons">
      <ul className="bf-gallery__icons">
        {entries.map(([name, Glyph]) => (
          <li key={name}><Glyph /><span>{name.replace(/Icon$/, "")}</span></li>
        ))}
      </ul>
    </Section>
  );
}
