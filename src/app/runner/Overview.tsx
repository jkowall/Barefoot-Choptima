import type { ReactNode } from "react";
import { noLongerApplying, orderedSteps } from "../../engine";
import type { RunState } from "../../engine";
import { StepList, StepRow, type StepVisualState } from "../../ui";
import { addedMark, findStep, stepNote, type RunContent } from "../content";
import { formatTime } from "../format";
import { RUNNER } from "../words";
import { rowFlags, valuesLine } from "./values";

export interface OverviewProps {
  readonly content: RunContent;
  readonly state: RunState;
  readonly focusedId?: string;
  readonly stale: readonly string[];
  readonly recheck?: readonly string[];
  /** Opens a step in the runner. Absent for a finished run, whose rows are read only. */
  readonly onOpen?: (stepId: string) => void;
}

/**
 * Every step that applies, by section, with its state in a glyph, a word, and a color. A completed
 * step that no longer applies is listed too, as no longer applying (engine.md 5.11).
 */
export function Overview({ content, state, focusedId, stale, recheck = [], onOpen }: OverviewProps) {
  const { definition, text } = content;
  const views = orderedSteps(definition, state);
  const gone = noLongerApplying(definition, state);
  const sections = definition.sections.filter((section) => views.some((view) => view.sectionId === section.id) || gone.some((view) => view.sectionId === section.id));
  return (
    <div className="bf-overview">
      {sections.map((section) => {
        const rows = [...views, ...gone]
          .filter((view) => view.sectionId === section.id)
          .sort((a, b) => section.steps.findIndex((step) => step.id === a.stepId) - section.steps.findIndex((step) => step.id === b.stepId));
        const title = text.sections[section.id]?.title ?? section.id;
        const settled = views.filter((view) => view.sectionId === section.id && view.status !== "pending").length;
        const total = views.filter((view) => view.sectionId === section.id).length;
        return (
          <section aria-label={title} className="bf-overview__section" key={section.id}>
            <div className="bf-overview__head">
              <h3 className="bf-overview__title">{title}</h3>
              <p className="bf-overview__count">{RUNNER.sectionCount(settled, total)}</p>
            </div>
            <StepList label={title}>
              {rows.map((view) => {
                const located = findStep(definition, view.stepId);
                if (located === undefined) return null;
                const stepState = state.steps[view.stepId];
                const applies = views.some((candidate) => candidate.stepId === view.stepId);
                let visual: StepVisualState = "pending";
                if (!applies) visual = "completed";
                else if (recheck.includes(view.stepId)) visual = "reverify";
                else if (view.status === "completed") visual = stale.includes(view.stepId) ? "stale" : "completed";
                else if (view.status === "skipped") visual = "skipped";
                else if (view.stepId === focusedId) visual = "active";
                let summary: ReactNode;
                if (!applies) summary = RUNNER.noLongerApplies;
                else if (view.status === "completed" && stepState) summary = valuesLine(located.step, stepState.values, text);
                else if (view.status === "skipped") summary = stepState?.skippedReason;
                const flag = applies && view.status === "completed" && stepState ? rowFlags(located.step, stepState.values, text) : undefined;
                const note = stepNote(definition.id, view.stepId);
                const added = addedMark(located.step, text);
                return (
                  <StepRow
                    action={text.steps[view.stepId]?.action ?? view.stepId}
                    {...(added ? { added } : {})}
                    key={view.stepId}
                    {...(flag ? { flag } : {})}
                    {...(note ? { note } : {})}
                    officialNumber={view.officialNumber}
                    {...(onOpen && applies ? { onOpen: () => onOpen(view.stepId) } : {})}
                    state={visual}
                    {...(summary ? { summary } : {})}
                    {...(stepState?.completedAt && view.status === "completed" ? { time: formatTime(stepState.completedAt) } : {})}
                  />
                );
              })}
            </StepList>
          </section>
        );
      })}
    </div>
  );
}
