import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { UnitGeneration } from "../checklists/types";
import { defaultUnit } from "./config";
import { cueLabel, sealLubricant, sealTiming } from "./guide";
import type { Selection } from "./parts";
import type { Playback } from "./playback";
import type { CameraCommand, Details, Face, View, createScene } from "./scene";
import { webgl } from "./webgl";

const icons = {
  left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7",
  out: "M5 12h14", in: "M5 12h14M12 5v14",
  home: "M3 10l9-7 9 7M5 9v12h5v-7h4v7h5V9",
  rear: "M3 10a10 5 0 1 0 6-4.6M3 5v5h5M12 8v9",
  focus: "M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
};
const tools = { left: "Rotate left", right: "Rotate right", out: "Zoom out", in: "Zoom in", rear: "Rear view", focus: "Focus part", home: "Reset camera" };
const keys: Record<string, CameraCommand> = { ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", ArrowUp: "up", "+": "in", "=": "in", "-": "out", Home: "home" };

interface Props {
  generation: UnitGeneration;
  view: View;
  onPick?: (selection: Selection) => void;
  onDetails?: (details: Details) => void;
  rear?: boolean;
  onFace?: (face: Face) => void;
  /** How long the model must stay on screen before it loads. Loading it slows the first taps. */
  delay?: number;
  /** Whether the model is there to see. While it is not, its place can hold a picture. */
  onLive?: (live: boolean) => void;
}

/** Lazy, on-demand WebGL. Keep every text and checklist control outside the canvas. */
export function Viewport({ generation, view, onPick, onDetails, onFace, rear = false, delay = 0, onLive }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Awaited<ReturnType<typeof createScene>> | null>(null);
  // "lost": the device took the graphics back. "fallback": it has none to give.
  const [phase, setPhase] = useState<"loading" | "visible" | "lost" | "fallback">("loading");
  const failed = phase === "lost" || phase === "fallback";
  const [retry, setRetry] = useState(0);
  const [face, setFace] = useState<Face>("Front");
  const [hover, setHover] = useState("");
  const [playback, setPlayback] = useState<Playback>();
  const media = view.media ?? view.rig.media ?? "cartridge";
  const unitKey = JSON.stringify(view.rig.unit ?? defaultUnit);
  const readUnit = useEffectEvent(() => view.rig.unit ?? defaultUnit);
  const mount = view.rig.mount;
  const interactive = !!onPick;
  const listed = !!onDetails;
  const pick = useEffectEvent((selected: Selection) => onPick?.(selected));
  const orientation = useEffectEvent((next: Face) => {
    setFace(next);
    onFace?.(next);
  });
  const live = useEffectEvent((shown: boolean) => onLive?.(shown));
  const report = useEffectEvent((details: Details) => onDetails?.(details));
  const initialize = useEffectEvent(() => {
    scene.current?.update(view);
    if (rear) scene.current?.command("rear");
  });

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    let closed = false;
    let timer: number | undefined;
    function fallback(lost = false) {
      if (closed) return;
      closed = true;
      scene.current?.dispose();
      scene.current = null;
      setHover("");
      setPhase(lost ? "lost" : "fallback");
      live(false);
    }
    const start = async () => {
      // The unit is built for the explorer's list of parts even where nothing can draw it, and for nothing else.
      if (!listed && !webgl(node)) return fallback();
      try {
        const { createScene } = await import("./scene");
        const drawn = () => {
          setPhase("visible");
          live(true);
        };
        const made = await createScene(node!, () => !closed, generation, media, readUnit(), mount, pick, report, () => fallback(true), interactive ? setHover : undefined, orientation, setPlayback, drawn);
        if (closed) return made?.dispose();
        scene.current = made;
        initialize();
      } catch { fallback(); }
    };
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        observer.disconnect();
        timer = window.setTimeout(() => void start(), delay);
      }
    });
    observer.observe(node);
    return () => {
      closed = true;
      observer.disconnect();
      window.clearTimeout(timer);
      scene.current?.dispose();
      scene.current = null;
      live(false);
    };
  }, [generation, media, mount, unitKey, retry, interactive, listed, delay]);
  useEffect(() => { scene.current?.update(view); }, [view]);
  // A phone can take the graphics away from a page in the background. The model comes back with the page.
  useEffect(() => {
    if (phase !== "lost") return;
    const returned = () => {
      if (document.visibilityState !== "visible") return;
      setPhase("loading");
      setRetry(count => count + 1);
    };
    document.addEventListener("visibilitychange", returned);
    return () => { document.removeEventListener("visibilitychange", returned); };
  }, [phase]);
  const setAspect = useEffectEvent(() => {
    scene.current?.command(rear ? "rear" : "home");
  });
  useEffect(() => { setAspect(); }, [rear]);
  const guide = phase === "visible" && view.cue && playback;
  const bottle = guide && view.cue?.seal && guide.percent / 100 < sealTiming.clear;
  const label = guide && (guide.playing ? "Pause" : guide.percent === 100 ? "Replay" : "Play");
  return (
    <div className={view.cue ? "rig-preview rig-preview--guide" : "rig-preview"}>
      <canvas ref={canvas} key={generation + media + mount + unitKey + retry} tabIndex={phase !== "visible" ? undefined : 0}
        aria-label="3D equipment model" aria-hidden={failed}
        aria-description="Drag or use the arrow keys to rotate. Pinch or use plus and minus to zoom. Home resets the camera."
        onKeyDown={event => {
          if (Object.hasOwn(keys, event.key)) {
            event.preventDefault();
            scene.current?.command(keys[event.key]);
          }
        }} />
      {hover && <span className="rig-hover" aria-hidden="true">{hover}</span>}
      {phase === "loading" && <span className="rig-loading">Loading 3D…</span>}
      {failed && (
        <div className="rig-loading rig-loading--failed">
          <span>3D unavailable</span>
          <button type="button" className="rig-action" onClick={() => { setPhase("loading"); setRetry(retry + 1); }}>Retry 3D</button>
        </div>
      )}
      {phase === "visible" && (
        <div className="rig-camera" role="group" aria-label="Camera">
          {(Object.keys(tools) as (keyof typeof tools)[]).map(k => {
            if (k === "focus" && (!view.selected || !view.layers.unit)) return null;
            const front = k === "rear" && face === "Rear";
            const label = front ? "Front view" : tools[k];
            return <button type="button" title={label} aria-label={label} key={k} onClick={() => scene.current?.command(front ? "home" : k)}>
              <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[k]} /></svg>
            </button>;
          })}
        </div>
      )}
      {guide && (
        <div className="rig-playback" data-reduced={guide.reduced ? "" : undefined} role="group" aria-label="Step motion"
          aria-description={bottle ? `${sealLubricant}, ${cueLabel(view.cue!, guide.percent)}` : undefined}>
          {guide.reduced ? <span>Position</span> : (
            <button type="button" className="rig-action" aria-label={label + " step motion"} onClick={() => scene.current?.play("toggle")}>
              <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true">
                {guide.playing ? <path d="M4 3h4v14H4zm8 0h4v14h-4z"/> : guide.percent === 100
                  ? <path d="M3 10a7 7 0 1 0 2-5M3 2v5h5" fill="none" stroke="currentColor" strokeWidth="2"/>
                  : <path d="M5 2l12 8-12 8z"/>}
              </svg><span className="rig-playback__word">{label}</span>
            </button>
          )}
          <input type="range" min="0" max="100" step="1" aria-label="Step motion position" value={guide.percent}
            onChange={event => scene.current?.play(Number(event.target.value))} />
          <span className="rig-playback__label" data-pressure={view.cue!.breath ? "" : undefined}
            data-seal={view.cue!.seal?.end}>{cueLabel(view.cue!, guide.percent)}</span>
        </div>
      )}
    </div>
  );
}
