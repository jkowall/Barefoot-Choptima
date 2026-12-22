import { type ChangeEvent, type ReactNode, useId } from "react";
import { CheckIcon, TagIcon } from "./icons";

/**
 * The mark on a field this app added (the official item has no blank for it). Every word comes
 * from the caller, which takes them from the content. With a note, the mark opens to explain
 * itself on request; without one it is a plain mark.
 */
export interface FieldMarkView {
  readonly label: string;
  readonly note?: string;
}

/** The neutral mark beside an added field's label: a tag glyph and the mark's words, never a color of meaning. */
export function AddedFieldMark({ mark, id }: { readonly mark: FieldMarkView; readonly id?: string }) {
  if (mark.note === undefined) {
    return <span className="bf-field-mark" id={id}><TagIcon /><span>{mark.label}</span></span>;
  }
  return (
    <details className="bf-field-mark bf-field-mark--explained">
      <summary className="bf-field-mark__summary" id={id}><TagIcon /><span>{mark.label}</span></summary>
      <span className="bf-field-mark__note">{mark.note}</span>
    </details>
  );
}

/** The label row of a field: its label, and the added-field mark beside it when there is one. */
function FieldHead({ label, mark, markId }: { readonly label: ReactNode; readonly mark?: FieldMarkView; readonly markId?: string }) {
  if (mark === undefined) return <>{label}</>;
  return <div className="bf-field__head">{label}<AddedFieldMark id={markId} mark={mark} /></div>;
}

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined || undefined;
}

export interface NumberFieldProps {
  readonly label: string;
  /** Exactly what the diver typed. The field never reformats, rounds, or pads it. */
  readonly value: string;
  readonly onChange?: (raw: string) => void;
  /** The unit shown after the value, for example "mV". */
  readonly unit: string;
  /** The unit in words, for assistive technology, for example "millivolts". */
  readonly unitName?: string;
  readonly hint?: ReactNode;
  /** The id of a hint shown once for several fields, in place of `hint`. */
  readonly hintedBy?: string;
  /** The range flag slot: an InlineFlag when the value sits outside its expected range. */
  readonly flag?: ReactNode;
  /**
   * The frame that goes with the flag. "alert" (the default): a recorded value outside its range,
   * a red frame. "caution": a value refused at the field, for example a setting out of its bounds,
   * where nothing failed: a dashed violet frame, never red.
   */
  readonly flagTone?: "alert" | "caution";
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly name?: string;
  /** Marks a field this app added. */
  readonly mark?: FieldMarkView;
  /** The stored length limit, enforced by the input as TextField does: typing stops at it, visibly. */
  readonly maxLength?: number;
  /**
   * For a reading in a `ReadingGroup`, whose boxes stand side by side: its hint, mark, and flag go
   * under the whole group, so they carry the field's label.
   */
  readonly grouped?: boolean;
}

/** Readings side by side, as the instrument shows them, with what each one says of itself beneath. */
export function ReadingGroup({ count, children }: { readonly count: number; readonly children: ReactNode }) {
  return <div className="bf-readings-group" data-count={count}>{children}</div>;
}

/**
 * A reading. A text input with a decimal keypad on phones, so what is typed is what is stored:
 * no number spinner, no locale reformatting, no rounding.
 */
export function NumberField({ label, value, onChange, unit, unitName, hint, hintedBy, flag, flagTone = "alert", required, disabled, name, mark, maxLength, grouped = false }: NumberFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const flagId = `${id}-flag`;
  const markId = mark ? `${id}-mark` : undefined;
  return (
    <div className="bf-field bf-field--number" data-flagged={flag ? flagTone : undefined}>
      <div className="bf-number" data-disabled={disabled ? "" : undefined} data-required={required ? "" : undefined}>
        <label className="bf-field__label" htmlFor={id}>
          <span>{label}</span>
          <span className="bf-sr-only">, in {unitName ?? unit}</span>
          {required && <span className="bf-field__required">Required</span>}
        </label>
        <div className="bf-number__entry">
          <input
            aria-describedby={describedBy(markId, hintedBy, hintId, flag ? flagId : undefined)}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className="bf-number__input"
            disabled={disabled}
            enterKeyHint="done"
            id={id}
            inputMode="decimal"
            maxLength={maxLength}
            name={name}
            onChange={(event: ChangeEvent<HTMLInputElement>) => onChange?.(event.target.value)}
            readOnly={!onChange}
            required={required}
            spellCheck={false}
            type="text"
            value={value}
          />
          <span aria-hidden="true" className="bf-number__unit">{unit}</span>
        </div>
      </div>
      {(mark || hint || flag) && (
        <div className="bf-field__about">
          {(grouped || mark) && (
            <div className="bf-field__of">
              {grouped && <span aria-hidden="true">{label}</span>}
              {mark && <AddedFieldMark id={markId} mark={mark} />}
            </div>
          )}
          {hint && <p className="bf-field__hint" id={hintId}>{hint}</p>}
          {flag && <div className="bf-field__flag" id={flagId}>{flag}</div>}
        </div>
      )}
    </div>
  );
}

export interface TextFieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
  /** "alert" (the default) frames the field in red; "caution" in dashed violet, for a value refused where nothing failed. */
  readonly errorTone?: "alert" | "caution";
  readonly maxLength?: number;
  readonly multiline?: boolean;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly placeholder?: string;
  readonly name?: string;
  /** Marks a field this app added. */
  readonly mark?: FieldMarkView;
}

export function TextField({ label, value, onChange, hint, error, errorTone = "alert", maxLength, multiline, required, disabled, placeholder, name, mark }: TextFieldProps) {
  const id = useId();
  const markId = mark ? `${id}-mark` : undefined;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const countId = maxLength ? `${id}-count` : undefined;
  const shared = {
    "aria-describedby": describedBy(markId, hintId, errorId, countId),
    "aria-invalid": error ? true : undefined,
    className: "bf-text-input",
    disabled,
    id,
    maxLength,
    name,
    placeholder,
    readOnly: !onChange,
    required,
    value,
  };
  return (
    <div className="bf-field" data-invalid={error ? errorTone : undefined}>
      <FieldHead
        label={(
          <label className="bf-field__label" htmlFor={id}>
            <span>{label}</span>
            {required && <span className="bf-field__required">Required</span>}
          </label>
        )}
        mark={mark}
        markId={markId}
      />
      {multiline
        ? <textarea {...shared} onChange={(event) => onChange?.(event.target.value)} rows={3} />
        : <input {...shared} onChange={(event) => onChange?.(event.target.value)} type="text" />}
      <div className="bf-field__meta">
        {hint && <p className="bf-field__hint" id={hintId}>{hint}</p>}
        {maxLength && <p className="bf-field__count" id={countId}>{value.length} of {maxLength}</p>}
      </div>
      {error && <div className="bf-field__flag" id={errorId}>{error}</div>}
    </div>
  );
}

export interface ChoiceOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly disabled?: boolean;
}

/**
 * A choice among a few options, as large radio buttons. The selected option is filled, bold,
 * and carries a check, so it reads without color. Nothing is selected until the diver chooses.
 * `message` is a flag under the options (for example an InlineFlag saying a choice is needed),
 * tied to the group for a screen reader along with the hint.
 */
export function SegmentedChoice<T extends string>({ label, value, options, onChange, hint, name, message, mark, joined = false }: {
  readonly label: string;
  readonly value: T | undefined;
  readonly options: readonly ChoiceOption<T>[];
  readonly onChange?: (value: T) => void;
  readonly hint?: ReactNode;
  readonly name?: string;
  readonly message?: ReactNode;
  /** Marks a field this app added. */
  readonly mark?: FieldMarkView;
  /** One row of joined segments, for a control over what a screen shows. The label and the hint are for a screen reader alone. */
  readonly joined?: boolean;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const messageId = message ? `${id}-message` : undefined;
  const markId = mark ? `${id}-mark` : undefined;
  const describedBy = [markId, messageId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset aria-describedby={describedBy} className={joined ? "bf-choice bf-choice--joined" : "bf-choice"}>
      <legend className={joined ? "bf-sr-only" : "bf-field__label"}>{label}</legend>
      {mark && <AddedFieldMark id={markId} mark={mark} />}
      <div className="bf-choice__options" data-count={options.length}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <label className="bf-choice__option" data-disabled={option.disabled ? "" : undefined} data-selected={selected ? "" : undefined} key={option.value}>
              <input
                checked={selected}
                className="bf-choice__input"
                disabled={option.disabled}
                name={name ?? id}
                onChange={() => onChange?.(option.value)}
                type="radio"
                value={option.value}
              />
              {!joined && <span aria-hidden="true" className="bf-choice__mark">{selected && <CheckIcon />}</span>}
              <span className="bf-choice__label">{option.label}</span>
            </label>
          );
        })}
      </div>
      {message && <div className="bf-choice__message" id={messageId}>{message}</div>}
      {hint && <p className={joined ? "bf-sr-only" : "bf-field__hint"} id={hintId}>{hint}</p>}
    </fieldset>
  );
}

/** An on or off setting or observation. The state is written out as well as shown by the switch. */
export function Toggle({ label, description, checked, onChange, disabled, mark }: {
  readonly label: string;
  /** Marks a field this app added. */
  readonly mark?: FieldMarkView;
  readonly description?: ReactNode;
  readonly checked: boolean;
  readonly onChange?: (checked: boolean) => void;
  readonly disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="bf-toggle">
      <span className="bf-toggle__text">
        <span className="bf-toggle__label" id={`${id}-label`}>{label}</span>
        {mark && <AddedFieldMark id={`${id}-mark`} mark={mark} />}
        {description && <span className="bf-toggle__description" id={`${id}-description`}>{description}</span>}
      </span>
      <button
        aria-checked={checked}
        aria-describedby={[mark ? `${id}-mark` : undefined, description ? `${id}-description` : undefined].filter(Boolean).join(" ") || undefined}
        aria-labelledby={`${id}-label`}
        className="bf-switch"
        data-on={checked ? "" : undefined}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        role="switch"
        type="button"
      >
        <span aria-hidden="true" className="bf-switch__track"><span className="bf-switch__thumb">{checked && <CheckIcon />}</span></span>
        <span aria-hidden="true" className="bf-switch__state">{checked ? "On" : "Off"}</span>
      </button>
    </div>
  );
}
