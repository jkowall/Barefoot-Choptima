/** The settings the three Barefoot apps share, from device to device through the real Worker (documentation/sync.md section 13). */
import { beforeEach, describe, expect, it } from "vitest";
import type { Settings } from "../src/storage";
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

  it("go to another account with the times they had", async () => {
    value(await phone.repo.changeSettings(() => ({ pressureUnit: "psi" })));
    await phone.settle();
    world.wait(9);
    phone.account = "account-2";
    phone.cookie = await world.server.signIn("account-2");
    expect((await phone.sync({ replace: true })).kind).toBe("done");
    expect(world.server.db.raw.prepare("SELECT changed_at AS at FROM account_settings WHERE user_id = 'account-2'").all().map((row) => ({ ...row }))).toEqual([{ at: BASE_MS }]);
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
