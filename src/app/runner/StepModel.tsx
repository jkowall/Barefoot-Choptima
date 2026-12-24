import { useMemo, type WheelEvent } from "react";
import type { UnitGeneration } from "../../checklists/types";
import type { Media, Rig } from "../../rig/config";
import { runnerView } from "../../rig/stepView";
import { Viewport } from "../../rig/Viewport";
import { isWide } from "../wide";
import "../../rig/viewer.css";

/** Loading the model slows the first taps, so it waits for someone who stays. */
const SETTLE_MS = 600;

interface StepModelProps {
  readonly generation: UnitGeneration;
  /** The step on the stage, or none for the whole unit. */
  readonly step: string | undefined;
  readonly rig: Rig;
  readonly media: Media;
  /** Lays the parts of the whole unit out beside each other. */
  readonly apart?: boolean;
  /** The wheel always scrolls the page, as over a picture. */
  readonly scrolls?: boolean;
  readonly onLive: (live: boolean) => void;
}

/** On top of the step, and on a screen that is not a step, the wheel scrolls the page. Beside it, the wheel zooms the model, as in the explorer. */
function passWheel(event: WheelEvent, scrolls: boolean) {
  if ((scrolls || !isWide()) && !event.ctrlKey) event.stopPropagation();
}

/** The model on a screen's stage. In a run it stays mounted from step to step, and only its view changes. */
export function StepModel({ generation, step, rig, media, apart = false, scrolls = false, onLive }: StepModelProps) {
  const view = useMemo(() => ({ ...runnerView(generation, step, rig, media), spread: apart ? 1 : 0 }), [generation, step, rig, media, apart]);
  return (
    <div className="rig-step" onWheelCapture={(event) => passWheel(event, scrolls)}>
      <Viewport delay={SETTLE_MS} generation={generation} onLive={onLive} view={view} />
    </div>
  );
}
