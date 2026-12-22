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
  readonly onLive: (live: boolean) => void;
}

/** On top of the step the wheel scrolls the page. Beside it, the wheel zooms the model, as in the explorer. */
function passWheel(event: WheelEvent) {
  if (!isWide() && !event.ctrlKey) event.stopPropagation();
}

/** The model on the runner's stage. It stays mounted from step to step, and only its view changes. */
export function StepModel({ generation, step, rig, media, onLive }: StepModelProps) {
  const view = useMemo(() => runnerView(generation, step, rig, media), [generation, step, rig, media]);
  return (
    <div className="rig-step" onWheelCapture={passWheel}>
      <Viewport delay={SETTLE_MS} generation={generation} onLive={onLive} view={view} />
    </div>
  );
}
