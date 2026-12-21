import { describe, expect, it } from "vitest";
import { captureAccountReturn, clearAccountOutcome, peekAccountOutcome, readAccountReturn } from "./accountReturn";
import { ACCOUNT_OUTCOMES } from "./types";

describe("readAccountReturn", () => {
  it("reads every outcome the Worker sends, and opens Settings when the address has no route", () => {
    for (const outcome of ACCOUNT_OUTCOMES) {
      expect(readAccountReturn({ pathname: "/", search: `?account=${outcome}`, hash: "" })).toEqual({ outcome, replaceWith: "/#/settings" });
    }
  });

  it("keeps a route and any other query parameter", () => {
    expect(readAccountReturn({ pathname: "/", search: "?a=1&account=linked", hash: "#/today" })).toEqual({ outcome: "linked", replaceWith: "/?a=1#/today" });
  });

  it("cleans the address of an outcome this build does not know, and shows nothing for it", () => {
    expect(readAccountReturn({ pathname: "/", search: "?account=%3Cb%3E", hash: "" })).toEqual({ outcome: undefined, replaceWith: "/#/settings" });
    expect(readAccountReturn({ pathname: "/", search: "?account=", hash: "#/" })).toEqual({ outcome: undefined, replaceWith: "/#/settings" });
  });

  it("changes nothing for an ordinary address", () => {
    expect(readAccountReturn({ pathname: "/", search: "", hash: "#/cells" })).toEqual({ outcome: undefined, replaceWith: undefined });
    expect(readAccountReturn({ pathname: "/", search: "?accounts=signed-in", hash: "" })).toEqual({ outcome: undefined, replaceWith: undefined });
  });
});

describe("captureAccountReturn", () => {
  it("replaces the address once, without a history entry, and holds the outcome until it is cleared", () => {
    const replaced: string[] = [];
    const win = {
      location: { pathname: "/", search: "?account=signed-in", hash: "" },
      history: { state: null, replaceState: (_state: unknown, _unused: string, url: string) => { replaced.push(url); } },
    } as unknown as Pick<Window, "location" | "history">;
    captureAccountReturn(win);
    captureAccountReturn(win);
    expect(replaced).toEqual(["/#/settings"]);
    expect(peekAccountOutcome()).toBe("signed-in");
    expect(peekAccountOutcome()).toBe("signed-in");
    clearAccountOutcome();
    expect(peekAccountOutcome()).toBeUndefined();
  });
});
