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
import { changeBetween, deviceStampsOf, fieldStampsOf, withFieldsOf } from "./merge";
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
  /** While it waits: what the account last answered, if it has. */
  readonly answered?: { readonly value: string | null; readonly changedAt: number };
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
function setHere(settings: Settings | undefined, deviceId: string): Record<string, Kept> {
  if (settings === undefined) return {};
  const stamps = stampsOf(settings);
  const values: Record<string, Kept> = {};
  for (const { field, name, toShared } of FIELDS) {
    const stamp = stamps.get(field);
    if (!chosen(settings, stamps, field)) continue;
    // A record from before field stamps does not say when each was set. Nor does a stamp of another
    // device, from a file or from sync: it can be of when that device heard of the choice.
    const parsed = settings.fieldStamps === undefined || stamp === undefined ? undefined : parseHlc(stamp);
    values[name] = { value: toShared(settings[field]), changedAt: parsed?.ok === true && parsed.value.deviceId === deviceId ? parsed.value.ms : 0, waits: true };
  }
  return values;
}

export type Shared = ReturnType<typeof createShared>;

export function createShared(core: Core, nowMs: () => number) {
  const stateIn = (tx: IDBTransaction): Promise<R<SharedState | undefined>> => getOne(tx, "sync", SHARED_KEY, asOwn<SharedState>);
  const put = (tx: IDBTransaction, state: SharedState) => request(tx.objectStore("sync").put(wrap(state), SHARED_KEY));
  const recordIn = (tx: IDBTransaction) => getOne(tx, "settings", SETTINGS_KEY, asSettings);

  /** Drops every version of the record that waits to be sent, for one written next to go in their place. */
  async function unqueueIn(tx: IDBTransaction): Promise<void> {
    const outbox = tx.objectStore("outbox");
    for (const key of await request(outbox.index("record").getAllKeys(["settings", SETTINGS_KEY]))) await request(outbox.delete(key));
  }

  /** Copies a change of the shared settings to the record, when there is one. */
  async function copyIn(tx: IDBTransaction, stored: Settings | undefined, change: SettingsChange): Promise<R<Settings | undefined>> {
    if (stored === undefined || Object.keys(change).length === 0) return ok(stored);
    return core.changeIn(tx, "settings", SETTINGS_KEY, stored, changeBetween("settings", stored, { ...stored, ...change } as Settings));
  }

  /** What the record has to change to say what is shared. A setting that is not shared yet stays as it is there. */
  function behind(settings: Settings | undefined, values: SharedState["values"]): SettingsChange {
    const change: Record<string, string | undefined> = {};
    for (const { field, name, toShared, fromShared } of FIELDS) {
      const kept = values[name];
      if (settings !== undefined && kept !== undefined && toShared(settings[field]) !== kept.value) change[field] = fromShared(kept.value);
    }
    return change as SettingsChange;
  }

  /** What is kept for this account. */
  async function stateFor(tx: IDBTransaction, accountId: string): Promise<R<SharedState>> {
    const stored = await stateIn(tx);
    if (!stored.ok) return stored;
    if (stored.value?.accountId === accountId) return ok(stored.value);
    // A version before shared settings began with this account. It told the diver that the name stays
    // on this device, so a name waits here until the diver saves it.
    const settings = await recordIn(tx);
    if (!settings.ok) return settings;
    const device = await core.deviceIn(tx);
    if (!device.ok) return device;
    const { name, ...others } = setHere(settings.value, device.value.deviceId);
    const state: SharedState = { accountId, values: name?.value === null ? { ...others, name } : others };
    await put(tx, state);
    return ok(state);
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
        const answered = kept?.waits === true ? kept.answered : kept;
        values[name] = { value, changedAt: Math.max(nowMs(), (kept?.changedAt ?? -1) + 1), waits: true, ...(answered === undefined ? {} : { answered: { value: answered.value, changedAt: answered.changedAt } }) };
      }
      // The first record starts with what is shared already, as when a new device is set up.
      if (before === undefined) for (const { field, name, fromShared } of FIELDS) if (values[name] !== undefined) left[field] = fromShared(values[name].value);
      await put(tx, { ...state.value, values, ...(own === undefined ? {} : { ownTheme: own }) });
      return ok(left as SettingsChange);
    },

    /**
     * Begins with an account. On a device that syncs for the first time (`first`), what the diver had set
     * here waits to be sent. For another account than the last, nothing does: what this device holds can
     * have come from that one, and a version before this one said that the name stays on the device.
     */
    async joinIn(tx: IDBTransaction, accountId: string, first: boolean): Promise<R<void>> {
      const state = await stateIn(tx);
      if (!state.ok) return state;
      const settings = await recordIn(tx);
      if (!settings.ok) return settings;
      const device = await core.deviceIn(tx);
      if (!device.ok) return device;
      const own = state.value?.ownTheme;
      await put(tx, { accountId, values: first ? setHere(settings.value, device.value.deviceId) : {}, ...(own === undefined ? {} : { ownTheme: own }) });
      return ok(undefined);
    },

    /** What waits to be sent to this account. */
    async waitingIn(tx: IDBTransaction, accountId: string): Promise<R<readonly SharedSetting[]>> {
      const state = await stateFor(tx, accountId);
      if (!state.ok) return state;
      return ok(Object.entries(state.value.values).flatMap(([name, { value, changedAt, waits }]) => (waits === true ? [{ name, value, changedAt }] : [])));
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
      let moved = false;
      let shows = false;
      for (const { name } of FIELDS) {
        const mine = values[name];
        const answer = held.find((setting) => setting.name === name);
        const answered = mine?.waits === true && sent.some((setting) => setting.name === name && setting.changedAt === mine.changedAt && setting.value === mine.value);
        // The server's answer to this very change stands, also where it gave it an earlier time.
        if (answer === undefined ? !answered : mine !== undefined && !answered && answer.changedAt <= mine.changedAt) continue;
        const next: Kept = answer === undefined ? { value: mine?.value ?? null, changedAt: mine?.changedAt ?? 0 } : { value: answer.value, changedAt: answer.changedAt };
        values[name] = next;
        moved = true;
        shows ||= mine === undefined || next.value !== mine.value;
      }
      if (moved) await put(tx, { ...state.value, values });
      // Also a record that came after the settings did, or from a build that knows nothing of them.
      const settings = await recordIn(tx);
      if (!settings.ok) return settings;
      const copied = await copyIn(tx, settings.value, behind(settings.value, values));
      return copied.ok ? ok(shows) : copied;
    },

    /** Keeps the theme of this device apart from the other devices and apps, as it is now, or goes back to the shared one. */
    async keepThemeIn(tx: IDBTransaction, apart: boolean): Promise<R<void>> {
      const state = await stateIn(tx);
      if (!state.ok || state.value === undefined) return state.ok ? ok(undefined) : state;
      const settings = await recordIn(tx);
      if (!settings.ok) return settings;
      const { ownTheme, ...rest } = state.value;
      if (!apart) {
        await put(tx, rest);
        return ok(undefined);
      }
      const now = settings.value === undefined ? undefined : shown(settings.value, state.value).theme;
      const { theme, ...others } = rest.values;
      const values = theme?.waits !== true ? rest.values : theme.answered === undefined ? others : { ...others, theme: theme.answered };
      await put(tx, { ...rest, values, ownTheme: ownTheme ?? now ?? "dark" });
      if (theme?.waits !== true || settings.value === undefined) return ok(undefined);
      // One that still waited is this device's own from here on, so it leaves the record too, and every
      // version of it that waits to be sent.
      await unqueueIn(tx);
      const answered = theme.answered?.value;
      const written = await core.changeIn(tx, "settings", SETTINGS_KEY, settings.value, new Map([["theme", answered === "sunlight" ? "light-hc" : answered === "device" ? "system" : undefined]]));
      return written.ok ? ok(undefined) : written;
    },

    /**
     * Merges the settings of an imported file. While this device shares settings, the account has the
     * name, the theme, and the unit, and a file changes none of them: its times can be of when a device
     * heard of a choice, and not of the choice. The rest of the file stands. On a device that is not
     * set up yet, one that the account does not have comes from the file.
     */
    async importIn(tx: IDBTransaction, file: Settings): Promise<R<{ readonly written: boolean }>> {
      const syncing = await core.stateIn(tx);
      if (!syncing.ok) return syncing;
      const state = syncing.value === undefined ? await stateIn(tx) : await stateFor(tx, syncing.value.accountId);
      if (!state.ok) return state;
      if (state.value === undefined) return core.mergeIn(tx, "settings", file);
      const record = await recordIn(tx);
      if (!record.ok) return record;
      const taken = record.value !== undefined ? withFieldsOf("settings", file, FIELDS.map(({ field }) => field), record.value)
        : state.value.ownTheme !== undefined ? withFieldsOf("settings", file, ["theme"])
        : file;
      const merged = await core.mergeIn(tx, "settings", taken);
      if (!merged.ok || record.value !== undefined) return merged;
      const first = await recordIn(tx);
      if (!first.ok) return first;
      const change = behind(first.value, state.value.values);
      if (Object.keys(change).length === 0) return merged;
      // Only the version with the account's own settings is sent.
      await unqueueIn(tx);
      const copied = await copyIn(tx, first.value, change);
      return copied.ok ? merged : copied;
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
