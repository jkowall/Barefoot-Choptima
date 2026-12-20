import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button, IconButton } from "./Button";
import { InlineFlag } from "./feedback";
import { CloseIcon } from "./icons";

/** The engine's floor for a skip or override reason: at least 3 characters that are not spaces. */
export const MINIMUM_REASON_CHARACTERS = 3;

export function reasonLength(reason: string): number {
  return reason.replace(/\s/g, "").length;
}

export interface ReasonDialogProps {
  readonly open: boolean;
  /** For example "Skip step 12", "Finish the timer early", or "Reopen step 12". */
  readonly title: string;
  readonly description?: ReactNode;
  readonly label?: string;
  /** Names what confirming records, for example "Record the skip". */
  readonly confirmLabel: string;
  readonly onConfirm: (reason: string) => void;
  readonly onCancel: () => void;
  /** "modal" (a sheet on phones, a dialog on wide screens) or "inline" for the gallery. */
  readonly presentation?: "modal" | "inline";
  /** A reason is required for skip and override; reopening may leave it out. */
  readonly required?: boolean;
  /** Text already in the field, for the gallery. */
  readonly initialReason?: string;
}

/**
 * The reason entry for an override, a skip, or a reopen. Uses the native dialog element, so focus
 * is held inside and Escape cancels. The reason is written to the run log as typed.
 */
export function ReasonDialog(props: ReasonDialogProps) {
  const { open, onCancel, presentation = "modal" } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || presentation !== "modal") return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start in the reason field rather than on the close button.
      dialog.querySelector("textarea")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, presentation]);

  if (presentation === "inline") {
    return <div className="bf-dialog bf-dialog--inline"><ReasonForm {...props} /></div>;
  }
  return (
    <dialog
      className="bf-dialog"
      onCancel={(event) => { event.preventDefault(); onCancel(); }}
      ref={dialogRef}
    >
      {open && <ReasonForm {...props} />}
    </dialog>
  );
}

function ReasonForm({ title, description, label = "Reason", confirmLabel, onConfirm, onCancel, required = true, initialReason = "" }: ReasonDialogProps) {
  const id = useId();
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
    onConfirm(reason.trim());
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
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
          ref={fieldRef}
          rows={3}
          value={reason}
        />
        <p className="bf-field__hint" id={`${id}-hint`}>
          {required ? `At least ${MINIMUM_REASON_CHARACTERS} characters. ` : ""}Saved in the run record exactly as written.
        </p>
        {tried && !valid && (
          <div className="bf-field__flag" id={`${id}-error`}>
            <InlineFlag tone="alert">Write a reason of at least {MINIMUM_REASON_CHARACTERS} characters to continue.</InlineFlag>
          </div>
        )}
      </div>
      <footer className="bf-dialog__actions">
        <Button onClick={onCancel} variant="secondary">Cancel</Button>
        <Button type="submit" variant="primary">{confirmLabel}</Button>
      </footer>
    </form>
  );
}
