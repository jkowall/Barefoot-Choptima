import { Button, CloseIcon, DialogFrame, IconButton, InlineFlag } from "barefoot-design";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";

/** The engine's floor for a skip or override reason: at least 3 characters that are not spaces. */
export const MINIMUM_REASON_CHARACTERS = 3;

/**
 * Characters that are not spaces, counted as the engine's `reasonIsSufficient` counts them: by
 * code point, so an emoji is one character, never two. The dialog then accepts exactly the
 * reasons the engine records.
 */
export function reasonLength(reason: string): number {
  return [...reason.replace(/\s/gu, "")].length;
}

export interface ReasonDialogProps {
  readonly open: boolean;
  /** For example "Skip step 12", "Finish the timer early", or "Reopen step 12". */
  readonly title: string;
  readonly description?: ReactNode;
  readonly label?: string;
  /** Names what confirming records, for example "Record the skip". */
  readonly confirmLabel: string;
  /** The reason exactly as typed, or an empty string when it holds nothing but spaces. */
  readonly onConfirm: (reason: string) => void;
  readonly onCancel: () => void;
  /** "modal" (a sheet on phones, a dialog on wide screens) or "inline" for the gallery. */
  readonly presentation?: "modal" | "inline";
  /** A reason is required for skip and override; reopening may leave it out. */
  readonly required?: boolean;
  /** Text already in the field, for the gallery. */
  readonly initialReason?: string;
  /** Where the text is kept, under the field. Default: "Saved in the run record exactly as written." */
  readonly savedNote?: string;
  /** The longest text the field takes: 500 for a reason (the default), 2,000 for a note. */
  readonly maxLength?: number;
  /**
   * "forward" (the default): the confirm button is the gold primary. "irreversible": confirming
   * cannot be taken back (for example retiring a cell), so the dialog has no gold button and the
   * confirm action is the neutral outline, as in the irreversible confirmation.
   */
  readonly confirmTone?: "forward" | "irreversible";
}

/**
 * The reason entry for an override, a skip, or a reopen. The reason is written to the run log as
 * typed. It starts in the reason field rather than on the close button.
 */
export function ReasonDialog(props: ReasonDialogProps) {
  const id = useId();
  return (
    <DialogFrame focusSelector="textarea" onCancel={props.onCancel} open={props.open} presentation={props.presentation ?? "modal"} titleId={`${id}-title`}>
      <ReasonForm {...props} id={id} />
    </DialogFrame>
  );
}

function ReasonForm({ id, title, description, label = "Reason", confirmLabel, onConfirm, onCancel, required = true, initialReason = "", maxLength = 500, confirmTone = "forward", savedNote = "Saved in the run record exactly as written." }: ReasonDialogProps & { readonly id: string }) {
  const [reason, setReason] = useState(initialReason);
  const [tried, setTried] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const valid = !required || reasonLength(reason) >= MINIMUM_REASON_CHARACTERS;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid) {
      setTried(true);
      fieldRef.current?.focus();
      return;
    }
    // Saved exactly as written, as the dialog says: only a reason of nothing but spaces counts as none.
    onConfirm(reasonLength(reason) === 0 ? "" : reason);
  };

  return (
    <form aria-labelledby={`${id}-title`} className="bf-dialog__panel" method="dialog" noValidate onSubmit={submit}>
      <header className="bf-dialog__header">
        <h2 className="bf-dialog__title" id={`${id}-title`}>{title}</h2>
        <IconButton icon={<CloseIcon />} label="Cancel" onClick={onCancel} variant="quiet" />
      </header>
      {description && <div className="bf-dialog__description" id={`${id}-description`}>{description}</div>}
      <div className="bf-field" data-invalid={tried && !valid ? "" : undefined}>
        <label className="bf-field__label" htmlFor={`${id}-reason`}>
          <span>{label}</span>
          {required && <span className="bf-field__required">Required</span>}
        </label>
        <textarea
          aria-describedby={`${id}-hint${tried && !valid ? ` ${id}-error` : ""}`}
          aria-invalid={tried && !valid ? true : undefined}
          className="bf-text-input"
          id={`${id}-reason`}
          maxLength={maxLength}
          onChange={(event) => setReason(event.target.value)}
          ref={fieldRef}
          rows={3}
          value={reason}
        />
        <p className="bf-field__hint" id={`${id}-hint`}>
          {required ? `At least ${MINIMUM_REASON_CHARACTERS} characters. ` : ""}{savedNote}
        </p>
        {tried && !valid && (
          <div className="bf-field__flag" id={`${id}-error`}>
            <InlineFlag tone="alert">Write a reason of at least {MINIMUM_REASON_CHARACTERS} characters to continue.</InlineFlag>
          </div>
        )}
      </div>
      <footer className="bf-dialog__actions">
        <Button onClick={onCancel} variant="secondary">Cancel</Button>
        <Button type="submit" variant={confirmTone === "forward" ? "primary" : "secondary"}>{confirmLabel}</Button>
      </footer>
    </form>
  );
}
