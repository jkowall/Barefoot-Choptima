/** The settings the three Barefoot apps share, from device to device through the real Worker (documentation/sync.md section 13). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Settings } from "../src/storage";
import { SETTINGS_KEY } from "../src/storage/schema";
import { BASE_MS, createWorld, settleAll, value } from "./testing/devices";
import type { Device, World } from "./testing/devices";

let world: World;
let phone: Device;
let tablet: Device;
beforeEach(async () => {
  world = createWorld();
  phone = await world.device("phone");
  tablet = await world.device("tablet");
});

const settings = async (device: Device): Promise<Settings | undefined> => value(await device.repo.readSettings());
const waiting = async (device: Device) => value(await device.repo.sync.overview()).waiting;
const held = () => world.server.db.raw.prepare("SELECT name, value, changed_at AS at, app FROM account_settings ORDER BY name").all().map((row) => ({ ...row }));
/** As another Barefoot app stores one. */
const fromBlender = (name: string, stored: string | null, at: number) =>
  world.server.db.raw
    .prepare("INSERT INTO account_settings (user_id, name, value, changed_at, app) VALUES ('account-1', ?, ?, ?, 'blender') ON CONFLICT (user_id, name) DO UPDATE SET value = excluded.value, changed_at = excluded.changed_at, app = excluded.app")
    .run(name, stored, at);

/** Changes what a device stores behind its back, to stand in for an earlier version's writes. */
const inStore = (device: Device, store: string, work: (records: IDBObjectStore) => void) =>
  new Promise<void>((resolve, reject) => {
    const open = device.factory.open(device.name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(store, "readwrite");
      work(tx.objectStore(store));
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  });

describe("the shared settings", () => {
  it("send what the diver set, with when, and never a default", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    await phone.settle();
    expect(held()).toEqual([{ name: "units.pressure", value: '"psi"', at: BASE_MS, app: "choptima" }]);
    expect(await waiting(phone)).toBe(0);
  });

  it("send a theme set back to dark, which is a choice", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", theme: "light-hc" })));
    world.wait(3);
    value(await phone.repo.changeSettings(() => ({ theme: undefined })));
    await phone.settle();
    expect(held()).toContainEqual({ name: "theme", value: '"dark"', at: BASE_MS + 3000, app: "choptima" });
  });

  it("send nothing from a device that has not started syncing", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    expect(await waiting(phone)).toBe(0);
    expect(held()).toEqual([]);
  });

  it("take what another app changed, in the values this one uses", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    await phone.settle();
    world.wait(10);
    fromBlender("name", '"Ada B"', BASE_MS + 5000);
    fromBlender("theme", '"sunlight"', BASE_MS + 5000);
    fromBlender("units.pressure", '"bar"', BASE_MS + 5000);
    const { changes } = phone;
    await phone.settle();
    expect(await settings(phone)).toMatchObject({ diverName: "Ada B", theme: "light-hc", pressureUnit: "bar" });
    expect(phone.changes).toBeGreaterThan(changes);
    // The export has them too.
    expect(value(await phone.repo.exportAll()).settings).toMatchObject({ diverName: "Ada B", theme: "light-hc", pressureUnit: "bar" });
    // A look that brings nothing new says so.
    const quiet = phone.changes;
    await phone.settle();
    expect(phone.changes).toBe(quiet);
  });

  it("clear a name that another app cleared, and send one that is cleared here", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    await phone.settle();
    world.wait(5);
    fromBlender("name", null, BASE_MS + 5000);
    await phone.settle();
    expect(await settings(phone)).not.toHaveProperty("diverName");
    world.wait(5);
    value(await phone.repo.changeSettings(() => ({ diverName: "Bea" })));
    value(await phone.repo.changeSettings(() => ({ diverName: undefined })));
    await phone.settle();
    expect(held()).toContainEqual({ name: "name", value: null, at: BASE_MS + 10_001, app: "choptima" });
  });

  it("ignore a name or a value they do not know, and leave it in the account", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    await phone.settle();
    fromBlender("theme", '"sepia"', BASE_MS + 9);
    fromBlender("units.speed", '"kn"', BASE_MS + 9);
    fromBlender("units.pressure", "not json", BASE_MS + 9);
    await phone.settle();
    expect(await settings(phone)).toMatchObject({ pressureUnit: "psi" });
    expect(await settings(phone)).not.toHaveProperty("theme");
    expect(held()).toHaveLength(3);
  });

  it("end the same on two devices, the newest change of each setting winning", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    world.wait(1);
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "bar", theme: "system" })));
    world.wait(1);
    value(await phone.repo.changeSettings(() => ({ theme: "light-hc" })));
    await settleAll([phone, tablet]);
    for (const device of [phone, tablet]) expect(await settings(device)).toMatchObject({ pressureUnit: "bar", diverName: "Ada", theme: "light-hc" });
  });

  it("let a change made after a newer one was seen win, though this clock is behind", async () => {
    world.setSkew(tablet, -3600);
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    await settleAll([phone, tablet]);
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "bar" })));
    await settleAll([phone, tablet]);
    expect(await settings(phone)).toMatchObject({ pressureUnit: "bar" });
  });

  it("never store a time later than the server's, so a clock that is ahead does not win for good", async () => {
    const ahead = 30 * 86_400 + Math.floor((Date.now() - BASE_MS) / 1000);
    world.setSkew(phone, ahead);
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    await phone.settle();
    const [stored] = held() as unknown as readonly { readonly at: number }[];
    expect(stored?.at).toBeLessThanOrEqual(Date.now());
    expect(await waiting(phone)).toBe(0);
    fromBlender("units.pressure", '"bar"', Date.now() + 1);
    await phone.settle();
    expect(await settings(phone)).toMatchObject({ pressureUnit: "bar" });
  });

  it("keep a change made while a call was under way", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    await phone.settle();
    world.wait(1);
    phone.network = async (send) => {
      const answer = await send();
      world.wait(1);
      phone.network = (next) => next();
      value(await phone.repo.changeSettings(() => ({ diverName: "Ada" })));
      return answer;
    };
    await phone.sync();
    expect((await settings(phone))?.diverName).toBe("Ada");
    await phone.settle();
    expect(held()).toContainEqual({ name: "name", value: '"Ada"', at: BASE_MS + 2000, app: "choptima" });
  });

  it("keep a theme for one device alone: it is not sent, not replaced, and gives way once shared again", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "psi", theme: "system" })));
    await settleAll([phone, tablet]);
    value(await phone.repo.keepThemeApart(true));
    world.wait(1);
    value(await phone.repo.changeSettings(() => ({ theme: "light-hc" })));
    expect(await waiting(phone)).toBe(0);
    await settleAll([phone, tablet]);
    expect((await settings(tablet))?.theme).toBe("system");
    world.wait(1);
    value(await tablet.repo.changeSettings(() => ({ theme: undefined })));
    await settleAll([phone, tablet]);
    expect((await settings(phone))?.theme).toBe("light-hc");
    expect(value(await phone.repo.sync.overview()).shared?.themeApart).toBe(true);
    value(await phone.repo.keepThemeApart(false));
    expect(await settings(phone)).not.toHaveProperty("theme");
  });

  it("never go from one account to another, which brings its own", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    fromBlender("theme", '"sunlight"', BASE_MS + 5000);
    await phone.settle();
    world.server.db.raw.exec("INSERT OR IGNORE INTO users (id, created_at) VALUES ('account-2', 1)");
    phone.account = "account-2";
    phone.cookie = await world.server.signIn("account-2");
    world.server.db.raw.exec("INSERT INTO account_settings (user_id, name, value, changed_at, app) VALUES ('account-2', 'units.pressure', '\"bar\"', 5, 'blender')");
    expect((await phone.sync({ replace: true })).kind).toBe("done");
    await phone.settle();
    const theirs = () => world.server.db.raw.prepare("SELECT name, value FROM account_settings WHERE user_id = 'account-2' ORDER BY name").all().map((row) => ({ ...row }));
    expect(theirs()).toEqual([{ name: "units.pressure", value: '"bar"' }]);
    expect(await settings(phone)).toMatchObject({ pressureUnit: "bar", diverName: "Ada" });
    // Saved again, the name is this account's too.
    value(await phone.repo.changeSettings(() => ({ diverName: "Ada" })));
    await phone.settle();
    expect(theirs()).toContainEqual({ name: "name", value: '"Ada"' });
  });

  it("keep the name on a device that synced before settings were shared, until it is saved again", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    await phone.settle();
    // As the version before left it: synced, with nothing shared yet.
    world.server.db.raw.exec("DELETE FROM account_settings");
    await inStore(phone, "sync", (records) => void records.delete("shared"));
    await phone.settle();
    expect(held().map(({ name }) => name)).toEqual(["units.pressure"]);
    expect(await settings(phone)).toMatchObject({ diverName: "Ada" });
    expect(value(await phone.repo.sync.overview()).shared).not.toHaveProperty("diverName");
    value(await phone.repo.changeSettings(() => ({ diverName: "Ada" })));
    await phone.settle();
    expect(held()).toContainEqual({ name: "name", value: '"Ada"', at: BASE_MS, app: "choptima" });
  });

  it("send a name cleared before the first sync, so an older one does not come back", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    world.wait(3);
    value(await phone.repo.changeSettings(() => ({ diverName: undefined })));
    fromBlender("name", '"Old"', BASE_MS + 1);
    await phone.settle();
    expect(await settings(phone)).not.toHaveProperty("diverName");
    expect(held()).toContainEqual({ name: "name", value: null, at: BASE_MS + 3000, app: "choptima" });
  });

  it.each([["as it was", false], ["written again since", true]] as const)("send no default theme from a record of version 0.1.0, %s", async (_how, again) => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    const old = { ...(await settings(phone)) } as Record<string, unknown>;
    delete old.fieldStamps;
    await inStore(phone, "settings", (records) => void records.put({ v: 1, value: old }, SETTINGS_KEY));
    if (again) {
      world.wait(4);
      value(await phone.repo.changeSettings(() => ({ idleGapThresholdSeconds: 1200 })));
    }
    fromBlender("theme", '"sunlight"', 1);
    await phone.settle();
    expect((await settings(phone))?.theme).toBe("light-hc");
    expect(held()).toContainEqual({ name: "theme", value: '"sunlight"', at: 1, app: "blender" });
  });

  it("keep the time of a change sent again, so a newer one made meanwhile stays, though this clock is ahead", async () => {
    const start = Date.now();
    world.setSkew(phone, Math.floor((start - BASE_MS) / 1000) + 90);
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    phone.network = async (send) => { await send(); throw new TypeError("no answer"); };
    await phone.sync();
    phone.network = (send) => send();
    const [first] = held() as unknown as readonly { readonly at: number }[];
    fromBlender("units.pressure", '"bar"', (first?.at ?? 0) + 1000);
    vi.spyOn(Date, "now").mockImplementation(() => start + 120_000);
    world.wait(120);
    try {
      await phone.settle();
    } finally {
      vi.restoreAllMocks();
    }
    expect(await settings(phone)).toMatchObject({ pressureUnit: "bar" });
  });

  it("do not send a theme that still waited when the diver kept it on this device", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    await phone.settle();
    fromBlender("theme", '"device"', BASE_MS + 1);
    world.wait(5);
    value(await phone.repo.changeSettings(() => ({ theme: "light-hc" })));
    value(await phone.repo.keepThemeApart(true));
    await phone.settle();
    expect(held()).toContainEqual({ name: "theme", value: '"device"', at: BASE_MS + 1, app: "blender" });
    expect((await settings(phone))?.theme).toBe("light-hc");
    value(await phone.repo.keepThemeApart(false));
    expect((await settings(phone))?.theme).toBe("system");
  });

  it("keep the name of a device from before settings were shared, also when it goes to another account first", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    await phone.settle();
    world.server.db.raw.exec("DELETE FROM account_settings");
    await inStore(phone, "sync", (records) => void records.delete("shared"));
    phone.account = "account-2";
    phone.cookie = await world.server.signIn("account-2");
    expect((await phone.sync({ replace: true })).kind).toBe("done");
    await phone.settle();
    expect(held()).toEqual([]);
    expect(await settings(phone)).toMatchObject({ diverName: "Ada" });
  });

  it("keep the name when the version before had begun its first sync and not finished it", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada" })));
    value(await phone.repo.sync.beginAccount("account-1", false));
    await inStore(phone, "sync", (records) => void records.delete("shared"));
    await phone.settle();
    expect(held().map(({ name }) => name)).toEqual(["units.pressure"]);
  });

  it("send a theme kept on this device in no record either", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", theme: "system" })));
    await phone.settle();
    world.wait(5);
    value(await phone.repo.changeSettings(() => ({ theme: "light-hc" })));
    value(await phone.repo.keepThemeApart(true));
    await phone.settle();
    expect(world.server.rows().filter(({ kind }) => kind === "settings").map(({ body }) => body).join()).not.toContain("light-hc");
    expect(held()).toContainEqual(expect.objectContaining({ name: "theme", value: '"device"' }));
    expect((await settings(phone))?.theme).toBe("light-hc");
    expect(value(await phone.repo.exportAll()).settings?.theme).toBe("system");
  });

  it("are not changed by an imported file on a device that syncs, whose other settings are", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    await phone.settle();
    value(await phone.repo.keepThemeApart(true));
    world.wait(20);
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "bar", theme: "light-hc", diverName: "Bea", idleGapThresholdSeconds: 1200 })));
    value(await phone.repo.importAll(value(await tablet.repo.exportAll())));
    await phone.settle();
    expect(held()).toEqual([{ name: "units.pressure", value: '"psi"', at: BASE_MS, app: "choptima" }]);
    for (const shown of [await settings(phone), value(await phone.repo.exportAll()).settings]) {
      expect(shown).toMatchObject({ pressureUnit: "psi", idleGapThresholdSeconds: 1200 });
      expect(shown).not.toHaveProperty("theme");
      expect(shown).not.toHaveProperty("diverName");
    }
    expect(world.server.rows().map(({ body }) => body).join()).not.toMatch(/light-hc|Bea/);
  });

  it("let a file be restored before setup on a device that syncs, though the account has a theme the file never set", async () => {
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "psi", idleGapThresholdSeconds: 900 })));
    const file = value(await tablet.repo.exportAll());
    fromBlender("theme", '"sunlight"', BASE_MS);
    await phone.settle();
    value(await phone.repo.importAll(file));
    expect(await settings(phone)).toMatchObject({ theme: "light-hc", pressureUnit: "psi", idleGapThresholdSeconds: 900 });
    expect(value(await phone.repo.exportAll()).settings).toMatchObject({ theme: "light-hc" });
    await phone.settle();
    expect(await waiting(phone)).toBe(0);
  });

  it("keep their own stamps when a file is imported, so its device never takes itself for a copy", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "bar" })));
    await settleAll([phone, tablet]);
    const id = async () => value(await tablet.repo.deviceId());
    const before = await id();
    world.wait(10);
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "psi", idleGapThresholdSeconds: 900 })));
    value(await phone.repo.importAll(value(await tablet.repo.exportAll())));
    expect(await settings(phone)).toMatchObject({ pressureUnit: "bar", idleGapThresholdSeconds: 900 });
    await phone.settle();
    await settleAll([tablet, phone]);
    expect(await id()).toBe(before);
    expect(await settings(tablet)).toMatchObject({ pressureUnit: "psi" });
    expect(await settings(phone)).toMatchObject({ pressureUnit: "psi" });
  });

  it("are not changed by a file imported before the first sync of this version", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "bar", diverName: "Ada", theme: "light-hc" })));
    await phone.settle();
    await inStore(phone, "sync", (records) => records.delete("shared"));
    world.wait(10);
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Bo", theme: "system" })));
    value(await phone.repo.importAll(value(await tablet.repo.exportAll())));
    expect(await settings(phone)).toMatchObject({ pressureUnit: "bar", diverName: "Ada", theme: "light-hc" });
  });

  it("are taken from a file by a new device that syncs already, as the account has them", async () => {
    fromBlender("units.pressure", '"psi"', 5);
    await phone.settle();
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "bar", generation: "gen2" })));
    value(await phone.repo.importAll(value(await tablet.repo.exportAll())));
    expect(value(await phone.repo.exportAll()).settings).toMatchObject({ pressureUnit: "psi", generation: "gen2" });
    await phone.settle();
    // No version with the file's unit goes out on the way.
    const sent = world.server.rows().filter(({ kind }) => kind === "settings").map(({ body }) => String(body));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('"pressureUnit":"psi"');
  });

  it("restored from a file before the first sync give way to any the account has, and fill in the others", async () => {
    value(await tablet.repo.changeSettings(() => ({ pressureUnit: "bar", theme: "light-hc", diverName: "Ada" })));
    fromBlender("units.pressure", '"psi"', 5);
    world.wait(5);
    value(await phone.repo.importAll(value(await tablet.repo.exportAll())));
    expect(await settings(phone)).toMatchObject({ pressureUnit: "bar", theme: "light-hc", diverName: "Ada" });
    await phone.settle();
    expect(await settings(phone)).toMatchObject({ pressureUnit: "psi", theme: "light-hc", diverName: "Ada" });
    expect(held().map(({ name, at }) => [name, at])).toEqual([["name", 0], ["theme", 0], ["units.pressure", 5]]);
  });

  it("are in the first record that setup makes, so an export has the theme on screen", async () => {
    fromBlender("theme", '"sunlight"', 5);
    await phone.settle();
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", generation: "gen2" })));
    expect((await settings(phone))?.theme).toBe("light-hc");
    expect(value(await phone.repo.exportAll()).settings).toMatchObject({ theme: "light-hc" });
  });

  it("are known before the settings record is, for setup, whose empty name clears nothing", async () => {
    fromBlender("name", '"Ada"', 5);
    fromBlender("units.pressure", '"psi"', 5);
    await phone.settle();
    expect(await settings(phone)).toBeUndefined();
    expect(value(await phone.repo.sync.overview()).shared).toEqual({ themeApart: false, diverName: "Ada", pressureUnit: "psi" });
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi", diverName: "Ada", generation: "gen2" })));
    expect(value(await phone.repo.sync.overview()).waiting).toBe(1);
    await phone.settle();
    expect(held().map(({ app }) => app)).toEqual(["blender", "blender"]);
  });
});
