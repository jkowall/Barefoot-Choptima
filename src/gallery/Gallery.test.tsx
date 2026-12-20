import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NumberField, StepRow, StepList, Timer } from "../ui";
import Gallery from "./Gallery";
import { OXYGEN_SERIES } from "./mockData";

const html = renderToStaticMarkup(<Gallery />);

describe("component gallery", () => {
  it("says on screen that its values are mock data", () => {
    expect(html).toContain("Design system · mock data");
    expect(html).toContain("All values on this page are mock data");
  });

  it("shows every section the brief asks for", () => {
    for (const id of ["foundations", "buttons", "fields", "steps", "notes", "overview", "resume", "timer", "feedback", "dialog", "charts", "tiles", "icons"]) {
      expect(html).toContain(`data-gallery-section="${id}"`);
    }
  });

  it("shows each step state and each timer phase", () => {
    for (const state of ["pending", "active", "completed", "skipped", "stale", "reverify"]) {
      expect(html).toContain(`class="bf-step-card" data-state="${state}"`);
      expect(html).toContain(`class="bf-step-row" data-state="${state}"`);
    }
    for (const phase of ["idle", "running", "reached", "finished-early", "finished"]) {
      expect(html).toContain(`data-phase="${phase}"`);
    }
  });

  it("carries the unofficial notice", () => {
    expect(html).toContain("Not affiliated with or endorsed by Dive Rite");
  });

  it("sets no style attribute other than CSS custom properties", () => {
    const styles = [...html.matchAll(/style="([^"]*)"/g)].map((match) => match[1]);
    for (const style of styles) {
      for (const declaration of style.split(";").filter(Boolean)) {
        expect(declaration.trim().startsWith("--")).toBe(true);
      }
    }
  });

  it("uses no verdict words", () => {
    const text = html.replace(/<[^>]+>/g, " ");
    expect(text).not.toMatch(/\bsafe to dive\b/i);
    expect(text).not.toMatch(/\b(good|pass(ed)?)\b/i);
  });

  it("has four cells over twelve builds with one reading low", () => {
    expect(OXYGEN_SERIES).toHaveLength(4);
    for (const series of OXYGEN_SERIES) expect(series.points).toHaveLength(12);
    const flagged = OXYGEN_SERIES.filter((series) => series.points.some((point) => point.flagged !== undefined));
    expect(flagged.map((series) => series.label)).toEqual(["Cell 3C"]);
  });
});

describe("primitives as rendered", () => {
  it("shows a number field's value exactly as typed, with a decimal keypad", () => {
    for (const value of ["10.60", "7,9", "010.6", "1e1", ""]) {
      const markup = renderToStaticMarkup(<NumberField label="Cell 1" onChange={() => undefined} unit="mV" value={value} />);
      expect(markup).toContain(`value="${value}"`);
      expect(markup).toContain('inputMode="decimal"');
      expect(markup).toContain('type="text"');
    }
  });

  it("names a step row's state in words, not only by color", () => {
    const markup = renderToStaticMarkup(
      <StepList label="Steps">
        <StepRow action="A" officialNumber={3} state="skipped" />
        <StepRow action="B" officialNumber={null} state="stale" />
      </StepList>,
    );
    expect(markup).toContain("Skipped");
    expect(markup).toContain("Redo");
    expect(markup).toContain("Unnumbered");
  });

  it("marks the minimum reached with words and a plus sign, and stays gold with no check", () => {
    const markup = renderToStaticMarkup(<Timer label="Check" minimumSeconds={60} now={130_000} startedAt={0} />);
    expect(markup).toContain("Minimum reached");
    expect(markup).toContain("+1:10");
    expect(markup).not.toContain('data-tone="confirmed"');
    expect(markup).toContain('data-tone="active"');
  });
});
