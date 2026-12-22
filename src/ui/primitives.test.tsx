/// <reference types="node" />
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { reasonIsSufficient } from "../engine";
import { MESSAGE_SEVERITIES } from "../engine/cells/messages";
import { Button, Callout, ConfirmDialog, InlineFlag, SegmentedChoice } from "barefoot-design";
import { severityTone } from "./feedback";
import { MINIMUM_REASON_CHARACTERS, ReasonDialog, reasonLength } from "./ReasonDialog";
import { OriginNote, StepCard, StepRow, type StepNoteView } from "./steps";
import { Timer } from "./Timer";

const NOTE: StepNoteView = {
  label: "Why",
  heading: "Why this matters",
  text: "Test note text.",
  provenance: "Test provenance line.",
  sourcesLabel: "Sources",
  newTabLabel: "opens in a new tab",
  sources: [{ title: "Test source", url: "https://example.com/a", where: "Page 1" }],
};

describe("cell message tones", () => {
  it("maps every severity to a message tone, and none to confirmed", () => {
    for (const severity of MESSAGE_SEVERITIES) {
      expect(["alert", "caution", "info"]).toContain(severityTone(severity));
    }
    expect(severityTone("alert")).toBe("alert");
    expect(severityTone("caution")).toBe("caution");
    expect(severityTone("note")).toBe("info");
  });
});

/** Each CSS rule as [selector, declarations], from src/styles or, for "shared", barefoot-design. Enough for flat stylesheets. */
function rules(file: string): [string, string][] {
  const path = file === "shared" ? createRequire(import.meta.url).resolve("barefoot-design/components.css") : new URL(`../styles/${file}`, import.meta.url);
  const css = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => [match[1].trim(), match[2]]);
}

describe("buttons", () => {
  it("draws the destructive variant without red", () => {
    const markup = renderToStaticMarkup(<Button variant="destructive">Delete</Button>);
    expect(markup).toContain("bf-button--destructive");
  });

  it("puts red on no button style", () => {
    const buttons = ["shared", "controls.css", "menu.css", "shell.css", "screens.css"].flatMap(rules).filter(([selector]) => /bf-(icon-)?button/.test(selector));
    expect(buttons.filter(([selector]) => selector.includes("bf-button--destructive")).length).toBeGreaterThan(0);
    for (const [selector, body] of buttons) expect(body, selector).not.toMatch(/--bf-danger/);
  });
});

describe("callouts", () => {
  it("is a note unless an action triggered it", () => {
    expect(renderToStaticMarkup(<Callout title="Standing" tone="alert" />)).toContain('role="note"');
    expect(renderToStaticMarkup(<Callout announce title="After an action" tone="alert" />)).toContain('role="alert"');
  });

  it("still speaks the tone word for a standing alert", () => {
    expect(renderToStaticMarkup(<Callout title="Standing" tone="alert" />)).toContain("Alert: ");
  });
});

describe("timer", () => {
  it("never turns green before the step is completed", () => {
    expect(rules("steps.css").filter(([selector]) => selector.includes('data-phase="reached"')).length).toBeGreaterThan(0);
    for (const [selector, body] of rules("steps.css")) {
      if (/data-phase="(running|reached|idle)"/.test(selector)) expect(body, selector).not.toMatch(/--bf-safe/);
    }
  });

  it("shows the check only once the step is completed", () => {
    const reached = renderToStaticMarkup(<Timer label="Check" minimumSeconds={60} now={90_000} startedAt={0} />);
    const finished = renderToStaticMarkup(<Timer endedAt={90_000} label="Check" minimumSeconds={60} now={100_000} startedAt={0} />);
    expect(reached).toContain('data-phase="reached"');
    expect(reached).not.toContain('data-tone="confirmed"');
    expect(finished).toContain('data-tone="confirmed"');
  });
});

describe("step notes", () => {
  it("shows no control for a step with no note", () => {
    const markup = renderToStaticMarkup(<StepCard action="A" listTitle="Assembly" officialNumber={1} state="active" />);
    expect(markup).not.toContain("bf-note-toggle");
  });

  it("is a closed disclosure button by default, with its panel absent", () => {
    const markup = renderToStaticMarkup(<StepCard action="A" listTitle="Assembly" note={NOTE} officialNumber={1} state="active" />);
    expect(markup).toMatch(/<button aria-controls="[^"]+" aria-expanded="false" class="bf-note-toggle" type="button">/);
    expect(markup).toContain(">Why<");
    expect(markup).not.toContain("Test note text.");
  });

  it("opens in place with the note, the provenance line, and safe new-tab source links", () => {
    const markup = renderToStaticMarkup(<StepCard action="A" listTitle="Assembly" note={NOTE} noteOpen officialNumber={1} state="active" />);
    const controls = /aria-controls="([^"]+)" aria-expanded="true"/.exec(markup)?.[1];
    expect(controls).toBeTruthy();
    expect(markup).toContain(`id="${controls}"`);
    expect(markup).toContain("Why this matters");
    expect(markup).toContain("Test note text.");
    expect(markup).toContain("Test provenance line.");
    expect(markup).toContain('href="https://example.com/a" rel="noopener noreferrer" target="_blank"');
    expect(markup).toContain("Test source");
  });

  it("gives a row an icon-only Why button, named by the control word, outside the row's own button", () => {
    const markup = renderToStaticMarkup(<StepRow action="A" note={NOTE} officialNumber={1} onOpen={() => undefined} state="pending" />);
    const hit = markup.slice(markup.indexOf('class="bf-step-row__hit"'), markup.indexOf("</button>"));
    expect(hit).not.toContain("bf-step-row__why");
    expect(markup).toMatch(/<button aria-controls="[^"]+" aria-expanded="false" aria-label="Why" class="bf-step-row__why" type="button">/);
    // Icon only: the word is the button's name, not visible text.
    expect(markup).not.toContain(">Why<");
    expect(markup).not.toContain("bf-note-toggle");
    const open = renderToStaticMarkup(<StepRow action="A" note={NOTE} noteOpen officialNumber={1} onOpen={() => undefined} state="pending" />);
    expect(open).toContain("bf-step-row__note");
    expect(open).toContain("Test note text.");
  });

  it("sets a row's values, flag, and skip reason beneath the action line, inside the row's target", () => {
    const markup = renderToStaticMarkup(<StepRow action="A" flag={<span className="bf-flag">Flag.</span>} officialNumber={4} onOpen={() => undefined} state="completed" summary="9.40 mV" />);
    const details = markup.slice(markup.indexOf('class="bf-step-row__details"'));
    expect(details).toContain("9.40 mV");
    expect(details).toContain("Flag.");
    expect(markup.indexOf("bf-step-row__details")).toBeLessThan(markup.indexOf("</button>"));
    expect(markup.indexOf("bf-step-row__state")).toBeLessThan(markup.indexOf("bf-step-row__details"));
  });

  it("uses no state tone for the note", () => {
    const markup = renderToStaticMarkup(<StepCard action="A" listTitle="Assembly" note={NOTE} noteOpen officialNumber={1} state="pending" />);
    const panel = markup.slice(markup.indexOf('class="bf-note"'));
    expect(panel).not.toMatch(/data-tone="(caution|alert|confirmed|active)"/);
  });
});

describe("added steps", () => {
  it("marks an added step with a neutral badge and its origin note", () => {
    const added = { label: "Added by this app", note: "Origin note text." };
    const card = renderToStaticMarkup(<StepCard action="A" added={added} listTitle="Post Dive" officialNumber={null} state="pending" />);
    expect(card).toContain('data-tone="neutral"');
    expect(card).toContain("Added by this app");
    expect(card).toContain("Origin note text.");
    const row = renderToStaticMarkup(<StepRow action="A" added={added} officialNumber={null} state="pending" />);
    expect(row).toContain("Added by this app");
    // AGENTS.md: the origin note goes wherever the step appears, the overview row included.
    expect(row).toContain("Origin note text.");
  });

  it("gives a step named outside a card or a row its origin note, with the tag glyph", () => {
    const note = renderToStaticMarkup(<OriginNote note="Origin note text." />);
    expect(note).toContain('class="bf-origin-note"');
    expect(note).toContain("<svg");
    expect(note).toContain("Origin note text.");
  });
});

describe("re-verification", () => {
  it("shows the recheck word, the re-verification text, and what was recorded", () => {
    const markup = renderToStaticMarkup(
      <StepCard action="A" listTitle="Assembly" officialNumber={3} recorded={[{ label: "Value", value: "9.22 V" }]} reverifyText="Still sealed." state="reverify" />,
    );
    expect(markup).toContain("Recheck");
    expect(markup).toContain("Still sealed.");
    expect(markup).toContain("9.22 V");
    expect(markup).toContain('data-tone="caution"');
  });
});

describe("confirmation dialog", () => {
  it("has no reason field and names what confirming does", () => {
    const markup = renderToStaticMarkup(
      <ConfirmDialog body="Body." confirmLabel="Record the acknowledgement" onCancel={() => undefined} onConfirm={() => undefined} open presentation="inline" title="Start anyway?" />,
    );
    expect(markup).not.toContain("<textarea");
    expect(markup).toContain("Record the acknowledgement");
    expect(markup).toContain("data-dialog-cancel");
    expect(markup).toContain("bf-button--primary");
  });

  it("has no gold button when confirming cannot be taken back", () => {
    for (const icon of [undefined, <span key="icon" />]) {
      const markup = renderToStaticMarkup(
        <ConfirmDialog body="Body." confirmIcon={icon} confirmLabel="Delete the run" confirmTone="irreversible" onCancel={() => undefined} onConfirm={() => undefined} open presentation="inline" title="Delete this run?" />,
      );
      expect(markup).toContain("Delete the run");
      expect(markup).toContain("data-dialog-cancel");
      expect(markup).not.toContain("bf-button--primary");
    }
  });

  it("names a modal dialog after its title", () => {
    const confirm = renderToStaticMarkup(<ConfirmDialog body="Body." confirmLabel="Abandon the run" confirmTone="irreversible" onCancel={() => undefined} onConfirm={() => undefined} open title="Abandon this run?" />);
    const confirmTitle = /<h2 class="bf-dialog__title" id="([^"]+)"/.exec(confirm)?.[1];
    expect(confirm).toContain(`<dialog aria-labelledby="${String(confirmTitle)}"`);
    const reason = renderToStaticMarkup(<ReasonDialog confirmLabel="Record the skip" onCancel={() => undefined} onConfirm={() => undefined} open title="Skip step 4" />);
    const reasonTitle = /<h2 class="bf-dialog__title" id="([^"]+)"/.exec(reason)?.[1];
    expect(reason).toContain(`<dialog aria-labelledby="${String(reasonTitle)}"`);
  });
});

describe("choice groups", () => {
  it("ties a message to its group for a screen reader, ahead of the hint", () => {
    const markup = renderToStaticMarkup(
      <SegmentedChoice hint="Hint." label="Unit generation" message={<InlineFlag tone="caution">Choose one to continue.</InlineFlag>} options={[{ value: "a", label: "A" }]} value={undefined} />,
    );
    const described = /<fieldset aria-describedby="([^"]+)"/.exec(markup)?.[1]?.split(" ") ?? [];
    expect(described).toHaveLength(2);
    expect(markup).toContain(`id="${String(described[0])}"`);
    expect(markup.indexOf(`id="${String(described[0])}"`)).toBeLessThan(markup.indexOf("Choose one to continue."));
    expect(markup).toContain('data-tone="caution"');
  });
});

describe("the reason dialog's length rule", () => {
  it("accepts exactly the reasons the engine records, counting an emoji as one character", () => {
    const samples = ["abc", "a b c", "ab", "a\u{1F600}", "\u{1F600}\u{1F600}", "\u{1F600}\u{1F600}\u{1F600}", "e\u0301x", "\u00a0ab\u00a0", "   ", "\u{1F3C4}\u200D\u2642"];
    for (const sample of samples) expect(reasonLength(sample) >= MINIMUM_REASON_CHARACTERS).toBe(reasonIsSufficient(sample));
    expect(reasonLength("a\u{1F600}")).toBe(2);
  });
});
