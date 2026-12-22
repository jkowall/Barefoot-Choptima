import { useEffect, useRef, useState } from "react";
import {
  buildCalendar,
  CELL_ORDER_LEAD_MAX_DAYS,
  CELL_ORDER_LEAD_MIN_DAYS,
  DEFAULT_REMINDER_NOTICE_DAYS,
  REMINDER_INTERVAL_MAX,
  REMINDER_INTERVAL_MIN,
  REMINDER_NOTES_MAX_LENGTH,
  REMINDER_NOTICE_MAX_DAYS,
  REMINDER_TITLE_MAX_LENGTH,
  reminderStatus,
} from "../../engine";
import type { IntervalUnit, ReminderRecord, ReminderStatus } from "../../engine";
import { parseCalendarDate } from "../../engine/cells/dates";
import { formatCalendarDate } from "../../engine/cells/messages";
import { CELL_ORDER_NOTE, describeInterval, describeReminder, REMINDER_SOURCE_NOTE } from "../../engine/reminders/messages";
import { Button, Callout, ConfirmDialog, DeleteIcon, DocumentIcon, InlineFlag, NumberField, PlusIcon, SegmentedChoice, severityTone, Stage, TextField } from "../../ui";
import { datedFileName, localCalendarDate } from "../format";
import { MissingCellDetails } from "../DueCells";
import { cellsUncertain } from "../due";
import { useNow } from "../hooks";
import { BackLink } from "../StageLink";
import { deleteReminder, saveReminder, updateSettings, useApp, type ReminderFields } from "../store";
import { useSyncs } from "../sync";
import { ERRORS, EXPORT, MAINTENANCE, SYNC } from "../words";
import { saveText } from "../settings/download";
import { NumberSetting, wholeIn } from "../settings/Settings";
import { calendarEvents } from "./calendarFile";
import { CellOrderItem, useCellOrders } from "./DuePanel";

type Editing = { readonly kind: "add" } | { readonly kind: "edit"; readonly reminder: ReminderRecord } | undefined;

const RANK: Readonly<Record<ReminderStatus["level"], number>> = { due: 0, "due-soon": 1, "no-date": 2, scheduled: 3 };

/** Every reminder in the order Today would list them: due, then due soon, then undated, then the rest by date. */
function ordered(reminders: readonly ReminderRecord[], today: string) {
  return reminders
    .map((reminder) => ({ reminder, status: reminderStatus(reminder, today) }))
    .sort((a, b) => RANK[a.status.level] - RANK[b.status.level]
      || (a.status.dueOn ?? "").localeCompare(b.status.dueOn ?? "")
      || a.reminder.title.localeCompare(b.reminder.title));
}

/** The diver's local date when an action runs, read from the clock then. */
function todayAtAction(): string {
  return localCalendarDate(Date.now());
}

/**
 * Maintenance: the diver's own reminders, the cell order lead time, and the calendar file. The app
 * supplies no interval: every reminder, its interval, and its last-done date are typed by the diver.
 */
export function Maintenance() {
  const { reminders, cells, settings } = useApp();
  const now = useNow(60_000);
  const today = localCalendarDate(now);
  const [editing, setEditing] = useState<Editing>(undefined);
  const [deleting, setDeleting] = useState<ReminderRecord | undefined>(undefined);
  const syncs = useSyncs();
  const [failed, setFailed] = useState(false);
  const [calendarFailed, setCalendarFailed] = useState(false);
  // Reminders whose Done today is being saved: a second click before it settles would be refused
  // as based on an older version, and would report a completion that was saved as not saved.
  const completing = useRef(new Set<string>());
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());
  const lead = settings?.cellOrderLeadDays;

  const done = async (reminder: ReminderRecord) => {
    if (completing.current.has(reminder.id)) return;
    completing.current.add(reminder.id);
    setSavingIds(new Set(completing.current));
    try {
      await complete(reminder);
    } finally {
      completing.current.delete(reminder.id);
      setSavingIds(new Set(completing.current));
    }
  };

  const complete = async (reminder: ReminderRecord) => {
    // The date at the moment of the click, not the display clock, which ticks once a minute.
    const fields: ReminderFields = { title: reminder.title, interval: reminder.interval, noticeDays: reminder.noticeDays, notes: reminder.notes, lastDoneOn: todayAtAction() };
    // Based on the version shown: a completion or edit from another tab in between is not overwritten.
    const outcome = await saveReminder(fields, reminder);
    setFailed(!outcome.ok);
  };

  const orders = useCellOrders(today);
  const uncertain = useApp(cellsUncertain);
  const events = calendarEvents(reminders, cells, lead);
  const download = async () => {
    // On the web a browser download; in the native shells the share sheet, as for exports.
    const outcome = await saveText(buildCalendar(events, new Date(Date.now()).toISOString(), MAINTENANCE.calendarName), datedFileName("barefoot-choptima-reminders", "ics", Date.now()), "text/calendar");
    setCalendarFailed(outcome === "failed");
  };

  return (
    <>
      <Stage
        actions={editing === undefined ? <Button icon={<PlusIcon />} onClick={() => setEditing({ kind: "add" })} variant="secondary">{MAINTENANCE.add}</Button> : undefined}
        back={<BackLink to="settings" />}
        size="band"
        title={MAINTENANCE.title}
      />
      <div className="bf-screen bf-maintenance">
        {failed && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout>}

        <section aria-labelledby="maintenance-reminders" className="bf-panel">
          <h2 className="bf-panel__title" id="maintenance-reminders">{MAINTENANCE.remindersTitle}</h2>
          {editing !== undefined && (
            <ReminderForm
              // The version is in the key, so opening Edit on a newer version resets the fields with it.
              key={editing.kind === "edit" ? `${editing.reminder.id}@${editing.reminder.updated}` : "add"}
              // Closes only the session that is still open: a slow save of another reminder's form
              // finishing after Edit was opened elsewhere leaves that newer form alone.
              onDone={() => {
                const session = editing;
                setEditing((current) => (current === session ? undefined : current));
              }}
              reminder={editing.kind === "edit" ? editing.reminder : undefined}
            />
          )}
          {reminders.length === 0 ? <p className="bf-panel__empty">{MAINTENANCE.remindersEmpty}</p> : (
            <ul className="bf-reminders">
              {ordered(reminders, today).map(({ reminder, status }) => (
                <ReminderItem
                  key={reminder.id}
                  onDelete={() => setDeleting(reminder)}
                  onDone={() => void done(reminder)}
                  onEdit={() => setEditing({ kind: "edit", reminder })}
                  // The open form holds this reminder's last-done date; Done today here would be undone by its Save.
                  editing={editing?.kind === "edit" && editing.reminder.id === reminder.id}
                  saving={savingIds.has(reminder.id)}
                  reminder={reminder}
                  status={status}
                  today={today}
                />
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="maintenance-order" className="bf-panel">
          <h2 className="bf-panel__title" id="maintenance-order">{MAINTENANCE.orderTitle}</h2>
          {orders.length > 0 && <ul className="bf-due">{orders.map((order) => <CellOrderItem key={order.cellId} order={order} />)}</ul>}
          <MissingCellDetails />
          <p className="bf-panel__note">{CELL_ORDER_NOTE.text}</p>
          <NumberSetting
            hint={<>{MAINTENANCE.orderHint(CELL_ORDER_LEAD_MIN_DAYS, CELL_ORDER_LEAD_MAX_DAYS)} {lead === undefined ? MAINTENANCE.orderOff : MAINTENANCE.orderCurrent(lead)}</>}
            initial={lead === undefined ? "" : String(lead)}
            label={MAINTENANCE.orderLabel}
            name="maintenance-order-lead"
            parse={(raw) => wholeIn(raw, CELL_ORDER_LEAD_MIN_DAYS, CELL_ORDER_LEAD_MAX_DAYS)}
            refused={MAINTENANCE.orderRefused(CELL_ORDER_LEAD_MIN_DAYS, CELL_ORDER_LEAD_MAX_DAYS)}
            save={(days) => updateSettings({ cellOrderLeadDays: days })}
            unit="days"
            unitName="days"
          />
          {lead !== undefined && (
            <div className="bf-setting__actions">
              <Button onClick={() => void updateSettings({ cellOrderLeadDays: undefined }).then((error) => setFailed(error !== undefined))} variant="quiet">{MAINTENANCE.orderTurnOff}</Button>
            </div>
          )}
        </section>

        <section aria-labelledby="maintenance-calendar" className="bf-panel">
          <h2 className="bf-panel__title" id="maintenance-calendar">{MAINTENANCE.calendarTitle}</h2>
          <p className="bf-panel__note">{MAINTENANCE.calendarIntro}</p>
          {calendarFailed && <Callout announce title={EXPORT.failedTitle} tone="alert">{EXPORT.saveFailedBody}</Callout>}
          {events.length === 0 ? <p className="bf-panel__empty">{uncertain ? MAINTENANCE.calendarEmptyHere : MAINTENANCE.calendarEmpty}</p> : (
            <div className="bf-export__item">
              <Button icon={<DocumentIcon />} onClick={() => void download()} variant="secondary">{MAINTENANCE.calendarButton}</Button>
              <p className="bf-field__hint">{MAINTENANCE.calendarSnapshot}</p>
            </div>
          )}
        </section>

        <p className="bf-panel__note">{REMINDER_SOURCE_NOTE.text}</p>

        <ConfirmDialog
          body={<><p>{deleting === undefined ? "" : MAINTENANCE.deleteBody(deleting.title)}</p>{syncs && <p>{SYNC.deleteEverywhere}</p>}</>}
          confirmIcon={<DeleteIcon />}
          confirmLabel={MAINTENANCE.deleteConfirm}
          confirmTone="irreversible"
          onCancel={() => setDeleting(undefined)}
          onConfirm={() => {
            const target = deleting;
            setDeleting(undefined);
            if (target !== undefined) void deleteReminder(target.id).then((error) => setFailed(error !== undefined));
          }}
          open={deleting !== undefined}
          title={MAINTENANCE.deleteTitle}
        />
      </div>
    </>
  );
}

function ReminderItem({ reminder, status, today, editing, saving, onDone, onEdit, onDelete }: {
  readonly reminder: ReminderRecord;
  readonly editing: boolean;
  readonly saving: boolean;
  readonly status: ReminderStatus;
  readonly today: string;
  readonly onDone: () => void;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}) {
  const busy = useApp((state) => state.busy);
  const message = describeReminder(status);
  return (
    <li className="bf-reminders__item">
      <div className="bf-reminders__head">
        <h3 className="bf-reminders__title">{reminder.title}</h3>
        {/* A reminder with nothing to act on is its date, on the title's line. */}
        {message.severity === "note" && <p className="bf-reminders__next">{message.headline}</p>}
      </div>
      {message.severity !== "note" && (
        <Callout title={message.headline} tone={severityTone(message.severity)}>
          {message.detail !== "" && <p>{message.detail}</p>}
        </Callout>
      )}
      <dl className="bf-reminders__facts">
        <div><dt>{MAINTENANCE.interval}</dt><dd>{describeInterval(reminder.interval)}</dd></div>
        <div><dt>{MAINTENANCE.lastDone}</dt><dd>{reminder.lastDoneOn === undefined ? MAINTENANCE.never : formatCalendarDate(reminder.lastDoneOn)}</dd></div>
        <div><dt>{MAINTENANCE.notice}</dt><dd>{MAINTENANCE.noticeValue(reminder.noticeDays)}</dd></div>
        {reminder.notes !== "" && <div><dt>{MAINTENANCE.notes}</dt><dd>{reminder.notes}</dd></div>}
      </dl>
      <div className="bf-reminders__actions">
        <Button disabled={busy || editing || saving || reminder.lastDoneOn === today} onClick={onDone} variant="secondary">{MAINTENANCE.doneToday}</Button>
        <Button onClick={onEdit} variant="secondary">{MAINTENANCE.edit}</Button>
        <Button icon={<DeleteIcon />} onClick={onDelete} variant="destructive">{MAINTENANCE.delete}</Button>
      </div>
    </li>
  );
}

/** Add a reminder, or edit one. The job's name is required; every other field states its bounds. */
function ReminderForm({ reminder, onDone }: { readonly reminder?: ReminderRecord; readonly onDone: () => void }) {
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [count, setCount] = useState(reminder === undefined ? "" : String(reminder.interval.count));
  const [unit, setUnit] = useState<IntervalUnit>(reminder?.interval.unit ?? "months");
  const [lastDone, setLastDone] = useState(reminder?.lastDoneOn ?? "");
  const [notice, setNotice] = useState(String(reminder?.noticeDays ?? DEFAULT_REMINDER_NOTICE_DAYS));
  const [notes, setNotes] = useState(reminder?.notes ?? "");
  const [tried, setTried] = useState(false);
  // The version the form opened with, so a change made since, in another tab or by an import, is kept.
  const [base] = useState(reminder);
  const [failed, setFailed] = useState<"storage" | "conflict" | "deleted" | undefined>(undefined);
  // One save at a time: a second submit before the first settles would store a second new reminder.
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  // The form opens over the list, so the focus and the screen go to it.
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    titleRef.current?.scrollIntoView({ block: "center" });
  }, []);

  const parsedCount = wholeIn(count, REMINDER_INTERVAL_MIN, REMINDER_INTERVAL_MAX);
  const parsedNotice = wholeIn(notice, 0, REMINDER_NOTICE_MAX_DAYS);
  const trimmedTitle = title.trim();
  const trimmedDate = lastDone.trim();
  const today = localCalendarDate(useNow(60_000));
  const dateBad = trimmedDate !== "" && parseCalendarDate(trimmedDate) === undefined;
  // A job is recorded as done on a day that has come: a later date would move the due date on unseen.
  const dateAhead = !dateBad && trimmedDate !== "" && trimmedDate > today;
  const problems = trimmedTitle === "" || parsedCount === undefined || parsedNotice === undefined || dateBad || dateAhead;

  const submit = async () => {
    setTried(true);
    if (problems || parsedCount === undefined || parsedNotice === undefined || inFlight.current) return;
    const fields: ReminderFields = {
      title: trimmedTitle,
      interval: { count: parsedCount, unit },
      ...(trimmedDate === "" ? {} : { lastDoneOn: trimmedDate }),
      noticeDays: parsedNotice,
      notes: notes.trim(),
    };
    inFlight.current = true;
    setSaving(true);
    try {
      const outcome = await saveReminder(fields, base);
      if (outcome.ok) onDone();
      else setFailed("conflict" in outcome ? "conflict" : "deleted" in outcome ? "deleted" : "storage");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <form
      aria-labelledby="reminder-form-title"
      className="bf-reminder-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h3 className="bf-reminders__title" id="reminder-form-title" ref={titleRef} tabIndex={-1}>{reminder === undefined ? MAINTENANCE.formAddTitle : MAINTENANCE.formEditTitle}</h3>
      {failed !== undefined && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{failed === "conflict" ? MAINTENANCE.changedElsewhere : failed === "deleted" ? MAINTENANCE.deletedElsewhere : ERRORS.notSavedBody}</Callout>}
      <TextField
        error={tried && trimmedTitle === "" ? <InlineFlag tone="caution">{MAINTENANCE.titleRequired}</InlineFlag> : undefined}
        errorTone="caution"
        hint={MAINTENANCE.titleHint}
        label={MAINTENANCE.titleLabel}
        maxLength={REMINDER_TITLE_MAX_LENGTH}
        name="reminder-title"
        onChange={setTitle}
        required
        value={title}
      />
      <div className="bf-reminder-form__interval">
        <NumberField
          flag={tried && parsedCount === undefined ? <InlineFlag tone="caution">{MAINTENANCE.countRefused(REMINDER_INTERVAL_MIN, REMINDER_INTERVAL_MAX)}</InlineFlag> : undefined}
          flagTone="caution"
          hint={MAINTENANCE.countHint(REMINDER_INTERVAL_MIN, REMINDER_INTERVAL_MAX)}
          label={MAINTENANCE.countLabel}
          name="reminder-count"
          onChange={setCount}
          required
          unit={unit === "days" ? "days" : "months"}
          value={count}
        />
        <SegmentedChoice
          label={MAINTENANCE.unitLabel}
          name="reminder-unit"
          onChange={setUnit}
          options={[{ value: "days", label: MAINTENANCE.units.days }, { value: "months", label: MAINTENANCE.units.months }]}
          value={unit}
        />
      </div>
      <TextField
        error={tried && (dateBad || dateAhead) ? <InlineFlag tone="caution">{dateBad ? MAINTENANCE.lastDoneInvalid : MAINTENANCE.lastDoneAhead}</InlineFlag> : undefined}
        errorTone="caution"
        hint={MAINTENANCE.lastDoneHint}
        label={MAINTENANCE.lastDoneLabel}
        maxLength={10}
        name="reminder-last-done"
        onChange={setLastDone}
        placeholder="YYYY-MM-DD"
        value={lastDone}
      />
      <NumberField
        flag={tried && parsedNotice === undefined ? <InlineFlag tone="caution">{MAINTENANCE.noticeRefused(REMINDER_NOTICE_MAX_DAYS)}</InlineFlag> : undefined}
        flagTone="caution"
        hint={MAINTENANCE.noticeHint(REMINDER_NOTICE_MAX_DAYS)}
        label={MAINTENANCE.noticeLabel}
        name="reminder-notice"
        onChange={setNotice}
        unit="days"
        value={notice}
      />
      <TextField label={MAINTENANCE.notesLabel} maxLength={REMINDER_NOTES_MAX_LENGTH} multiline name="reminder-notes" onChange={setNotes} value={notes} />
      <div className="bf-setting__actions">
        <Button disabled={saving} type="submit" variant="primary">{MAINTENANCE.save}</Button>
        <Button onClick={onDone} variant="secondary">{MAINTENANCE.cancel}</Button>
      </div>
    </form>
  );
}
