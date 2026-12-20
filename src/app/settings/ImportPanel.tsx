import { useRef, useState } from "react";
import { Button, Callout, ConfirmDialog, DocumentIcon, InlineFlag } from "../../ui";
import { formatFullDateTime } from "../format";
import { IMPORT_MAX_BYTES } from "../limits";
import { importDocument } from "../store";
import { ERRORS, IMPORT } from "../words";
import { importView, parseJson, type ImportView } from "./importOutcome";

const LIMIT_TEXT = `${String(IMPORT_MAX_BYTES / (1024 * 1024))} MB`;

/**
 * Import of a JSON export, all or nothing. A file over the size limit is refused before it is read.
 * Times ahead of this device's clock are explained first, and "Import anyway" sits behind the
 * irreversible confirmation. After an import every screen reads its data again (the store does it).
 */
export function ImportPanel({ onImported }: { readonly onImported?: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<ImportView>({ kind: "idle" });
  const [confirming, setConfirming] = useState(false);

  const run = async (document: unknown, allowFutureStamps: boolean) => {
    setView({ kind: "reading" });
    const result = await importDocument(document, allowFutureStamps);
    if (result.ok) {
      setView({ kind: "done", report: result.report });
      onImported?.();
    } else {
      setView(importView(result.storage, document));
    }
  };

  const choose = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = "";
    if (file === undefined) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setView({ kind: "refused", reason: IMPORT.tooLarge(LIMIT_TEXT) });
      return;
    }
    setView({ kind: "reading" });
    let text: string;
    try {
      text = await file.text();
    } catch {
      // The browser could not read the file (moved, removed, or no permission): nothing changed.
      setView({ kind: "refused", reason: IMPORT.unreadable });
      return;
    }
    const parsed = parseJson(text);
    if (!parsed.ok) {
      setView({ kind: "refused", reason: IMPORT.notExport });
      return;
    }
    await run(parsed.value, false);
  };

  return (
    <div className="bf-import">
      <input accept="application/json,.json" aria-label={IMPORT.choose} className="bf-sr-only" onChange={(event) => void choose(event.target.files?.[0])} ref={inputRef} tabIndex={-1} type="file" />
      <div className="bf-import__actions">
        <Button disabled={view.kind === "reading"} icon={<DocumentIcon />} onClick={() => inputRef.current?.click()} variant="secondary">{IMPORT.choose}</Button>
        {view.kind === "reading" && <span className="bf-panel__note" role="status">{IMPORT.reading}</span>}
      </div>
      {view.kind === "refused" && (
        <Callout announce title={IMPORT.refusedTitle} tone="caution">
          <p>{view.reason}</p>
          <p>{IMPORT.nothingChanged}</p>
        </Callout>
      )}
      {view.kind === "future" && (
        <Callout
          actions={<Button onClick={() => setConfirming(true)} variant="secondary">{IMPORT.importAnyway}</Button>}
          announce
          title={IMPORT.futureTitle}
          tone="caution"
        >
          <p>{IMPORT.futureBody(view.count, formatFullDateTime(view.latestMs))}</p>
          <p>{IMPORT.futureCheck}</p>
          <p>{IMPORT.nothingChanged}</p>
        </Callout>
      )}
      {view.kind === "future-limit" && (
        <Callout announce title={IMPORT.refusedTitle} tone="caution">
          <p>{IMPORT.futureLimitBody(formatFullDateTime(view.latestMs))}</p>
          <p>{IMPORT.nothingChanged}</p>
        </Callout>
      )}
      {view.kind === "not-saved" && <Callout announce title={ERRORS.notSavedTitle} tone="alert">{ERRORS.notSavedBody}</Callout>}
      {view.kind === "done" && (
        <Callout announce title={IMPORT.doneTitle} tone="info">
          <dl className="bf-import__report">
            <div><dt>{IMPORT.reportEventsAdded}</dt><dd>{view.report.eventsAdded}</dd></div>
            <div><dt>{IMPORT.reportEventsPresent}</dt><dd>{view.report.eventsAlreadyPresent}</dd></div>
            <div><dt>{IMPORT.reportRecordsWritten}</dt><dd>{view.report.recordsWritten}</dd></div>
            <div><dt>{IMPORT.reportRecordsKept}</dt><dd>{view.report.recordsKept}</dd></div>
            <div><dt>{IMPORT.reportSkipped}</dt><dd>{view.report.eventsSkippedDeleted + view.report.draftsSkippedDeleted}</dd></div>
            {view.report.futureStampsAccepted > 0 && <div><dt>{IMPORT.reportFuture}</dt><dd>{view.report.futureStampsAccepted}</dd></div>}
          </dl>
        </Callout>
      )}
      <ConfirmDialog
        body={view.kind === "future" ? <InlineFlag tone="caution">{IMPORT.anywayBody(formatFullDateTime(view.latestMs))}</InlineFlag> : ""}
        confirmLabel={IMPORT.anywayConfirm}
        confirmTone="irreversible"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          if (view.kind === "future") void run(view.document, true);
        }}
        open={confirming && view.kind === "future"}
        title={IMPORT.anywayTitle}
      />
    </div>
  );
}
