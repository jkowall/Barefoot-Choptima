import { useEffect, useRef, useState, type FormEvent } from "react";
import { updateSettings } from "../app/store";
import { useSyncs } from "../app/sync";
import { ERRORS, RIG_SETUPS as WORDS, SYNC } from "../app/words";
import { Button, ConfirmDialog, DeleteIcon, InlineFlag } from "../ui";
import { initialRig, MAX_SETUPS, SETUP_NAME_MAX, type Rig } from "./config";
import { addSetup, checkName, deleteSetup, renameSetup, setupName, setupNames, switchSetup } from "./setups";

/** `from`: the setup whose name is changed. Another one can be in use by the time the name is stored. */
type Naming = { readonly kind: "new" | "rename"; readonly from?: string; readonly raw: string; readonly refused?: "empty" | "taken" | "gone" };

/** Which saved setup is in use, and adding, renaming, and deleting one. It touches the rig alone. */
export function SetupPicker({ rig }: { rig: Rig }) {
  const syncs = useSyncs();
  const name = setupName(rig);
  const names = setupNames(rig);
  const [naming, setNaming] = useState<Naming>();
  const [deleting, setDeleting] = useState<string>();
  const [failed, setFailed] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const kind = naming?.kind;
  useEffect(() => { if (kind !== undefined) field.current?.select(); }, [kind]);

  // Each change is made on the setups as stored when it is written, after any edit still waiting.
  const change = async (next: (stored: Rig) => Rig) => {
    const error = await updateSettings(stored => ({ rig: next(stored?.rig ?? initialRig) }));
    setFailed(error !== undefined);
    return error === undefined;
  };
  const close = () => { setNaming(undefined); select.current?.focus(); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (naming === undefined) return;
    // Against the setups as stored too: another tab or device can have taken the name meanwhile.
    const { from } = naming;
    const check = (among: Rig) => (from !== undefined && !setupNames(among).includes(from) ? { refused: "gone" } as const : checkName(among, naming.raw, from));
    let checked = check(rig);
    if ("name" in checked) {
      const written = await change(stored => {
        checked = check(stored);
        return "refused" in checked ? stored : from === undefined ? addSetup(stored, checked.name) : renameSetup(stored, checked.name, from);
      });
      if (!written) return;
    }
    if ("refused" in checked) { setNaming({ ...naming, refused: checked.refused }); field.current?.focus(); return; }
    close();
  };
  return (
    <div className="rig-stack" role="group" aria-label={WORDS.group}>
      <label className="rig-field">{WORDS.label}
        <select ref={select} value={name} onChange={event => { const next = event.target.value; setNaming(undefined); void change(stored => switchSetup(stored, next)); }}>
          {names.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      {naming === undefined ? (
        <div className="rig-buttons">
          {names.length < MAX_SETUPS && <button type="button" className="rig-action" onClick={() => setNaming({ kind: "new", raw: "" })}>{WORDS.add}</button>}
          <button type="button" className="rig-action" onClick={() => setNaming({ kind: "rename", from: name, raw: name })}>{WORDS.rename}</button>
          {names.length > 1 && <button type="button" className="rig-action" onClick={() => setDeleting(name)}>{WORDS.delete}</button>}
        </div>
      ) : (
        <form className="rig-stack" onSubmit={event => void submit(event)}>
          <label className="rig-field">{naming.kind === "new" ? WORDS.newName : WORDS.changedName}
            <input ref={field} type="text" value={naming.raw} maxLength={SETUP_NAME_MAX} placeholder={WORDS.example} aria-invalid={naming.refused !== undefined}
              onChange={event => setNaming({ kind: naming.kind, ...(naming.from === undefined ? {} : { from: naming.from }), raw: event.target.value })} />
          </label>
          {naming.kind === "new" && <p className="rig-note">{WORDS.copies(name)}</p>}
          {naming.refused !== undefined && <div role="alert"><InlineFlag tone="caution">{WORDS.refused[naming.refused]}</InlineFlag></div>}
          <div className="rig-buttons">
            <Button type="submit" variant="secondary">{naming.kind === "new" ? WORDS.create : WORDS.save}</Button>
            <Button onClick={close} variant="quiet">{WORDS.cancel}</Button>
          </div>
        </form>
      )}
      {names.length >= MAX_SETUPS && <p className="rig-note">{WORDS.full(MAX_SETUPS)}</p>}
      {failed && <div role="alert"><InlineFlag tone="alert">{ERRORS.notSavedBody}</InlineFlag></div>}
      <ConfirmDialog
        body={<><p>{WORDS.deleteBody}</p>{syncs && <p>{SYNC.deleteEverywhere}</p>}</>}
        confirmIcon={<DeleteIcon />}
        confirmLabel={WORDS.deleteConfirm}
        confirmTone="irreversible"
        onCancel={() => setDeleting(undefined)}
        onConfirm={() => {
          const target = deleting;
          setDeleting(undefined);
          if (target !== undefined) void change(stored => deleteSetup(stored, target)).then(() => select.current?.focus());
        }}
        open={deleting !== undefined}
        title={WORDS.deleteTitle(deleting ?? "")}
      />
    </div>
  );
}
