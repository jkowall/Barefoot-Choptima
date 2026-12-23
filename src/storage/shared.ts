/**
 * The settings this device shares with the other Barefoot apps through the account: the diver's
 * name, the theme, and the pressure unit (documentation/sync.md section 13).
 *
 * Once the device syncs, they are kept here, beside the settings record, and every read shows these
 * in place of the record's own. The record still syncs by its own rules and takes a copy of each
 * change, for exports and for a build that knows nothing of them. The newest change wins by the
 * time of the change, which has to be comparable across three apps, so the record's stamps are not used.
 */
import { parseHlc } from "../engine";
import type { SharedSetting } from "../sync/settings";
import { asOwn } from "./core";
import type { Core } from "./core";
import { changeBetween, deviceStampsOf, fieldStampsOf } from "./merge";
import { asSettings } from "./codec";
import { request } from "./idb";
import { getOne, ok, wrap } from "./records";
import type { R } from "./records";
import { SETTINGS_KEY } from "./schema";
import type { Settings, SettingsChange, SharedOverview, ThemeSetting } from "./types";

const SHARED_KEY = "shared";

interface Kept {
  readonly value: string | null;
  readonly changedAt: number;
  /** It was changed here and the server has not answered it yet. */
  readonly waits?: true;
}

interface SharedState {
  readonly accountId: string;
  readonly values: Readonly<Record<string, Kept>>;
  /** The theme of this device alone, while the diver keeps it apart. It is neither sent nor replaced. */
  readonly ownTheme?: ThemeSetting;
}

/** The settings fields that are shared, each with its name and values there. An absent theme is dark. */
const FIELDS = [
  { field: "diverName", name: "name", toShared: (value: unknown) => (value === undefined ? null : String(value)), fromShared: (value: string | null) => value ?? undefined },
  { field: "theme", name: "theme", toShared: (value: unknown) => (value === "light-hc" ? "sunlight" : value === "system" ? "device" : "dark"), fromShared: (value: string | null) => (value === "sunlight" ? "light-hc" : value === "device" ? "system" : undefined) },
  { field: "pressureUnit", name: "units.pressure", toShared: (value: unknown) => (value === "psi" ? "psi" : "bar"), fromShared: (value: string | null) => (value === "psi" ? "psi" : "bar") },
] as const;

function withField(settings: Settings, field: (typeof FIELDS)[number]["field"], value: string | undefined): Settings {
  const result: Record<string, unknown> = { ...settings };
  if (value === undefined) delete result[field];
  else result[field] = value;
  return result as unknown as Settings;
}

/** The settings as this device uses them: the record, with the shared ones over its own. */
function shown(settings: Settings, state: SharedState | undefined): Settings {
  if (state === undefined) return settings;
  let result = settings;
  for (const { field, name, fromShared } of FIELDS) {
    const kept = state.values[name];
    if (kept !== undefined) result = withField(result, field, fromShared(kept.value));
  }
  return state.ownTheme === undefined ? result : withField(result, "theme", state.ownTheme === "dark" ? undefined : state.ownTheme);
}

/** The stamp of each field of the record. */
const stampsOf = (settings: Settings) => new Map([...fieldStampsOf("settings", settings), ...deviceStampsOf("settings", settings)]);

/**
 * Whether the record says that the diver chose this field. One with no value was cleared, or the theme
 * set to dark, only if it was changed on its own: a record written whole stamps every field it lacks.
 */
function chosen(settings: Settings, stamps: ReadonlyMap<string, string>, field: (typeof FIELDS)[number]["field"]): boolean {
  const stamp = stamps.get(field);
  return settings[field] !== undefined || (stamp !== undefined && [...stamps.values()].filter((other) => other === stamp).length === 1);
}

/** What the diver set of the shared settings before this device shared them, each with when. Nothing for a default. */
function setHere(settings: Settings | undefined): Record<string, Kept> {
  if (settings === undefined) return {};
  const stamps = stampsOf(settings);
  const values: Record<string, Kept> = {};
  for (const { field, name, toShared } of FIELDS) {
    const stamp = stamps.get(field);
    if (!chosen(settings, stamps, field)) continue;
    // A record from before field stamps does not say when each was set.
    const parsed = settings.fieldStamps === undefined || stamp === undefined ? undefined : parseHlc(stamp);
    values[name] = { value: toShared(settings[field]), changedAt: parsed?.ok === true ? parsed.value.ms : 0, waits: true };
  }
  return values;
}

export type Shared = ReturnType<typeof createShared>;

export function createShared(core: Core, nowMs: () => number) {
  const stateIn = (tx: IDBTransaction): Promise<R<SharedState | undefined>> => getOne(tx, "sync", SHARED_KEY, asOwn<SharedState>);
  const put = (tx: IDBTransaction, state: SharedState) => request(tx.objectStore("sync").put(wrap(state), SHARED_KEY));
  const recordIn = (tx: IDBTransaction) => getOne(tx, "settings", SETTINGS_KEY, asSettings);

  /** Copies a change of the shared settings to the record, when there is one. */
  async function copyIn(tx: IDBTransaction, stored: Settings | undefined, change: SettingsChange): Promise<R<Settings | undefined>> {
    if (stored === undefined || Object.keys(change).length === 0) return ok(stored);
    return core.changeIn(tx, "settings", SETTINGS_KEY, stored, changeBetween("settings", stored, { ...stored, ...change } as Settings));
  }

  return {
    /** The settings as every screen reads them. */
    async settingsIn(tx: IDBTransaction): Promise<R<Settings | undefined>> {
      const settings = await recordIn(tx);
      if (!settings.ok || settings.value === undefined) return settings;
      const state = await stateIn(tx);
      return state.ok ? ok(shown(settings.value, state.value)) : state;
    },

    /**
     * Takes the shared settings out of a change the diver made, and keeps each as the newest there is.
     * Returns the change that is left for the record: a theme of this device alone is not in it.
     */
    async changeIn(tx: IDBTransaction, before: Settings | undefined, change: SettingsChange): Promise<R<SettingsChange>> {
      const state = await stateIn(tx);
      if (!state.ok) return state;
      if (state.value === undefined) return ok(change);
      const { ownTheme } = state.value;
      const values = { ...state.value.values };
      const left: Record<string, unknown> = { ...change };
      let own = ownTheme;
      for (const { field, name, toShared } of FIELDS) {
        if (!Object.hasOwn(change, field)) continue;
        if (field === "theme" && ownTheme !== undefined) {
          own = change.theme ?? "dark";
          delete left.theme;
          continue;
        }
        const kept = values[name];
        const value = toShared(change[field]);
        // One that is set to what it shows already is no change. With no record nothing was shown but what
        // is kept, and a name that this device has not shared yet is shared once it is saved again.
        if (value === (kept !== undefined ? kept.value : before === undefined || field === "diverName" ? undefined : toShared(before[field]))) continue;
        // First setup leaves an empty name out, which is no choice to clear it.
        if (value === null && kept === undefined) continue;
        values[name] = { value, changedAt: Math.max(nowMs(), (kept?.changedAt ?? -1) + 1), waits: true };
      }
      await put(tx, { ...state.value, values, ...(own === undefined ? {} : { ownTheme: own }) });
      return ok(left as SettingsChange);
    },

    /**
     * What waits to be sent to this account. As the device joins it (`joining`), that is what the diver
     * had set here. A device that synced before settings were shared was told that the name stays on
     * it, so the name waits for the diver to save it. For another account than the last it is nothing:
     * what this device holds can have come from that one.
     */
    async waitingIn(tx: IDBTransaction, accountId: string, joining: boolean): Promise<R<readonly SharedSetting[]>> {
      const stored = await stateIn(tx);
      if (!stored.ok) return stored;
      let state = stored.value;
      if (state?.accountId !== accountId) {
        const settings = await recordIn(tx);
        if (!settings.ok) return settings;
        const { name, ...others } = state === undefined ? setHere(settings.value) : {};
        const values = name === undefined || (!joining && name.value !== null) ? others : { ...others, name };
        state = { accountId, values, ...(state?.ownTheme === undefined ? {} : { ownTheme: state.ownTheme }) };
        await put(tx, state);
      }
      return ok(Object.entries(state.values).flatMap(([name, { value, changedAt, waits }]) => (waits === true ? [{ name, value, changedAt }] : [])));
    },

    /**
     * Takes in what the account holds, in answer to a call that sent `sent`. A setting changed here
     * since then goes on waiting while it is the newer. Says whether what the device shows may have changed.
     */
    async takeIn(tx: IDBTransaction, accountId: string, sent: readonly SharedSetting[], held: readonly SharedSetting[]): Promise<R<boolean>> {
      const state = await stateIn(tx);
      if (!state.ok) return state;
      if (state.value === undefined || state.value.accountId !== accountId) return ok(false);
      const values = { ...state.value.values };
      const change: Record<string, string | undefined> = {};
      let moved = false;
      for (const { field, name, fromShared } of FIELDS) {
        const mine = values[name];
        const answer = held.find((setting) => setting.name === name);
        const answered = mine?.waits === true && sent.some((setting) => setting.name === name && setting.changedAt === mine.changedAt && setting.value === mine.value);
        // The server's answer to this very change stands, also where it gave it an earlier time.
        if (answer === undefined ? !answered : mine !== undefined && !answered && answer.changedAt <= mine.changedAt) continue;
        const next: Kept = answer === undefined ? { value: mine?.value ?? null, changedAt: mine?.changedAt ?? 0 } : { value: answer.value, changedAt: answer.changedAt };
        values[name] = next;
        moved = true;
        if (mine === undefined || next.value !== mine.value) change[field] = fromShared(next.value);
      }
      if (!moved) return ok(false);
      await put(tx, { ...state.value, values });
      const settings = await recordIn(tx);
      if (!settings.ok) return settings;
      const copied = await copyIn(tx, settings.value, change as SettingsChange);
      return copied.ok ? ok(Object.keys(change).length > 0) : copied;
    },

    /** Keeps the theme of this device apart from the other devices and apps, as it is now, or goes back to the shared one. */
    async keepThemeIn(tx: IDBTransaction, apart: boolean): Promise<R<void>> {
      const state = await stateIn(tx);
      if (!state.ok || state.value === undefined) return state.ok ? ok(undefined) : state;
      const settings = await recordIn(tx);
      if (!settings.ok) return settings;
      const { ownTheme, ...rest } = state.value;
      const now = settings.value === undefined ? undefined : shown(settings.value, state.value).theme;
      // One that still waits is this device's own from here on: the next answer brings the shared one.
      const { theme, ...others } = rest.values;
      const values = theme?.waits === true ? others : rest.values;
      await put(tx, apart ? { ...rest, values, ownTheme: ownTheme ?? now ?? "dark" } : rest);
      return ok(undefined);
    },

    /**
     * After an import has merged a file's settings into the record: one the file changed later is a
     * change made here, to be sent. The others go back to what is shared, so that the record, which an
     * export holds, says what the screens show.
     */
    async importedIn(tx: IDBTransaction): Promise<R<void>> {
      const state = await stateIn(tx);
      if (!state.ok || state.value === undefined) return state.ok ? ok(undefined) : state;
      const settings = await recordIn(tx);
      if (!settings.ok || settings.value === undefined) return settings.ok ? ok(undefined) : settings;
      const stamps = stampsOf(settings.value);
      const values = { ...state.value.values };
      const back: Record<string, string | undefined> = {};
      for (const { field, name, toShared, fromShared } of FIELDS) {
        const kept = values[name];
        const value = toShared(settings.value[field]);
        if (kept === undefined || value === kept.value) continue;
        const parsed = parseHlc(stamps.get(field) ?? "");
        const newer = parsed.ok && parsed.value.ms > kept.changedAt && chosen(settings.value, stamps, field);
        if (newer && !(field === "theme" && state.value.ownTheme !== undefined)) values[name] = { value, changedAt: Math.max(kept.changedAt + 1, Math.min(parsed.value.ms, nowMs())), waits: true };
        else back[field] = fromShared(kept.value);
      }
      await put(tx, { ...state.value, values });
      const copied = await copyIn(tx, settings.value, back as SettingsChange);
      return copied.ok ? ok(undefined) : copied;
    },

    /** What screens need to know of it: nothing before this device shares its settings. */
    async overviewIn(tx: IDBTransaction, accountId: string | undefined): Promise<R<{ readonly shared?: SharedOverview; readonly waiting: number }>> {
      const state = await stateIn(tx);
      if (!state.ok) return state;
      if (state.value === undefined || state.value.accountId !== accountId) return ok({ waiting: 0 });
      const { values, ownTheme } = state.value;
      const [name, unit] = [values.name?.value ?? undefined, values["units.pressure"]?.value];
      return ok({
        shared: { themeApart: ownTheme !== undefined, ...(name === undefined ? {} : { diverName: name }), ...(unit === "bar" || unit === "psi" ? { pressureUnit: unit } : {}) },
        waiting: Object.values(values).filter(({ waits }) => waits === true).length,
      });
    },
  };
}
