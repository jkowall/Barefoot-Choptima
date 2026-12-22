import { describe, expect, it } from "vitest";
import { clockOrder } from "./clocks";
import { mayFollow, orderUnknown, type Moment } from "./types";

const DAY = "2026-12-19";
const NOW = Date.parse(`${DAY}T15:00:00.000Z`);
/** Recorded when the device's clock said `at`, under a stamp of `stamped`. */
function moment(device: string, at: string, stamped = at, counter = 0): Moment {
  return { at: `${DAY}T${at}:00.000Z`, hlc: `${String(Date.parse(`${DAY}T${stamped}:00.000Z`))}-000${String(counter)}-${device}` };
}

describe("which of two devices' moments came first", () => {
  it("is as the two say by themselves when no clock is seen to have changed", () => {
    const moments = ["08:00", "09:00", "11:00", "14:00"].flatMap((at) => ["08:00", "09:00", "11:00", "14:00"].filter((stamped) => stamped >= at).flatMap((stamped) => ["device1", "device2"].map((device) => moment(device, at, stamped))));
    for (const a of moments) {
      for (const b of moments) {
        const clocks = clockOrder([a, b], NOW);
        // Two of one device can show that its clock changed, and are always in order themselves.
        expect(clocks.orderUnknown(a, b)).toBe(orderUnknown(a, b));
        expect(clocks.mayFollow(a, b)).toBe(mayFollow(a, b));
      }
    }
  });

  it("is not known from a date later than one the same device gave afterwards", () => {
    const [ahead, right] = [moment("device1", "14:00"), moment("device1", "09:00", "14:00", 1)];
    const other = moment("device2", "11:00");
    expect(clockOrder([ahead, other], NOW).orderUnknown(ahead, other)).toBe(false);
    expect(clockOrder([ahead, other, right], NOW).orderUnknown(ahead, other)).toBe(true);
    expect(clockOrder([right, other, ahead], NOW).mayFollow(other, ahead)).toBe(true);
    // Before both of its dates, or after a build that heard of it, there is no doubt.
    const early = moment("device2", "08:00");
    expect(clockOrder([ahead, right, early], NOW).orderUnknown(ahead, early)).toBe(false);
    // Another device's change says nothing of this one's.
    expect(clockOrder([ahead, other, moment("device3", "09:00", "14:00", 1)], NOW).orderUnknown(ahead, other)).toBe(false);
  });

  it("is not known from a date earlier than one the same device gave before, unless that one is more than a day still to come", () => {
    const [before, back] = [moment("device2", "10:30"), moment("device2", "08:30", "10:30", 1)];
    const other = moment("device1", "09:00", "14:00");
    expect(clockOrder([other, back], NOW).orderUnknown(back, other)).toBe(false);
    expect(clockOrder([other, back, before], NOW).orderUnknown(back, other)).toBe(true);
    const toCome = moment("device2", "23:00", "10:30");
    expect(clockOrder([other, back, toCome], NOW).orderUnknown(back, other)).toBe(true);
    const farAhead = { ...toCome, at: "2027-12-19T23:00:00.000Z" };
    expect(clockOrder([other, back, farAhead], NOW).orderUnknown(back, other)).toBe(false);
    expect(clockOrder([other, back, farAhead], Date.parse(farAhead.at) - 24 * 3600_000).orderUnknown(back, other)).toBe(true);
  });

  it("is known within a device, whatever its dates", () => {
    const [ahead, right] = [moment("device1", "14:00"), moment("device1", "09:00", "14:00", 1)];
    const clocks = clockOrder([ahead, right], NOW);
    expect(clocks.orderUnknown(ahead, right)).toBe(false);
    expect([clocks.mayFollow(right, ahead), clocks.mayFollow(ahead, right)]).toEqual([true, false]);
  });
});
