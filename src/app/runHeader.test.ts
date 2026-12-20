import { describe, expect, it } from "vitest";
import { headerLines } from "./runHeader";
import { headerFromSettings, settingsWith } from "./store";

describe("headerLines", () => {
  it("shows nothing for a run with no header record", () => {
    expect(headerLines(undefined)).toEqual([]);
  });

  it("lists each recorded value in order, exactly as entered, and leaves out the empty ones", () => {
    expect(headerLines({ diver: "", unitSerial: "OC-0042 ", location: "Blue Grotto, FL", buddy: "  Sam" })).toEqual([
      { key: "unitSerial", label: "Unit serial", value: "OC-0042 ", identifier: true },
      { key: "location", label: "Location", value: "Blue Grotto, FL", identifier: false },
      { key: "buddy", label: "Buddy", value: "  Sam", identifier: false },
    ]);
  });
});

describe("headerFromSettings", () => {
  it("copies the diver name and unit serial from Settings at the start, with location and buddy empty", () => {
    const settings = settingsWith(undefined, { diverName: "A. Diver", unitSerial: "OC-7" }, "stamp");
    expect(headerFromSettings(settings)).toEqual({ diver: "A. Diver", unitSerial: "OC-7", location: "", buddy: "" });
  });

  it("starts empty when Settings holds neither", () => {
    expect(headerFromSettings(undefined)).toEqual({ diver: "", unitSerial: "", location: "", buddy: "" });
  });
});
