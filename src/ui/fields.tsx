import { type ChangeEvent, type ReactNode, useId } from "react";
import { CheckIcon } from "./icons";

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
}

/**
 * A reading. A text input with a decimal keypad on phones, so what is typed is what is stored:
 * no number spinner, no locale reformatting, no rounding.
 */
export function NumberField({ label, value, onChange, unit, unitName, hint, flag, flagTone = "alert", required, disabled, name }: NumberFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const flagId = `${id}-flag`;
  return (
    <div className="bf-field" data-flagged={flag ? flagTone : undefined}>
      <label className="bf-field__label" htmlFor={id}>
        <span>{label}</span>
        <span className="bf-sr-only">, in {unitName ?? unit}</span>
        {required && <span className="bf-field__required">Required</span>}
      </label>
      <div className="bf-number" data-disabled={disabled ? "" : undefined}>
        <input
          aria-describedby={describedBy(hintId, flag ? flagId : undefined)}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className="bf-number__input"
          disabled={disabled}
          enterKeyHint="done"
          id={id}
          inputMode="decimal"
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
      {hint && <p className="bf-field__hint" id={hintId}>{hint}</p>}
      <div className="bf-field__flag" id={flagId}>{flag}</div>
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
}

export function TextField({ label, value, onChange, hint, error, errorTone = "alert", maxLength, multiline, required, disabled, placeholder, name }: TextFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const countId = maxLength ? `${id}-count` : undefined;
  const shared = {
    "aria-describedby": describedBy(hintId, errorId, countId),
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
      <label className="bf-field__label" htmlFor={id}>
        <span>{label}</span>
        {required && <span className="bf-field__required">Required</span>}
      </label>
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
export function SegmentedChoice<T extends string>({ label, value, options, onChange, hint, name, message }: {
  readonly label: string;
  readonly value: T | undefined;
  readonly options: readonly ChoiceOption<T>[];
  readonly onChange?: (value: T) => void;
  readonly hint?: ReactNode;
  readonly name?: string;
  readonly message?: ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const messageId = message ? `${id}-message` : undefined;
  const describedBy = [messageId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset aria-describedby={describedBy} className="bf-choice">
      <legend className="bf-field__label">{label}</legend>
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
              <span aria-hidden="true" className="bf-choice__mark">{selected && <CheckIcon />}</span>
              <span className="bf-choice__label">{option.label}</span>
            </label>
          );
        })}
      </div>
      {message && <div className="bf-choice__message" id={messageId}>{message}</div>}
      {hint && <p className="bf-field__hint" id={hintId}>{hint}</p>}
    </fieldset>
  );
}

/** An on or off setting or observation. The state is written out as well as shown by the switch. */
export function Toggle({ label, description, checked, onChange, disabled }: {
  readonly label: string;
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
        {description && <span className="bf-toggle__description" id={`${id}-description`}>{description}</span>}
      </span>
      <button
        aria-checked={checked}
        aria-describedby={description ? `${id}-description` : undefined}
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
