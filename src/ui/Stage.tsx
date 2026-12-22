import { createContext, useContext, type ReactNode, type Ref } from "react";

/** What AppShell puts at the end of every title row under 900 px. From there the navigation row has it. */
export const StageTools = createContext<ReactNode>(undefined);

/** A picture of the unit or one of its parts, drawn from the 3D model (scripts/render-rig-stills.mjs). */
export interface StagePicture {
  readonly src: string;
  /** The same picture for the pale stage of the Sunlight theme, where its see-through parts need a dark outline. */
  readonly sunlight?: string;
  /** What the picture shows, in the explorer's names, for example "Oxygen cells". */
  readonly label: string;
  /** Artwork that runs out of its lower edge, such as an instrument on its cable: it stands on the stage's edge. */
  readonly grounded?: boolean;
}

export interface StageProps {
  /** The screen's title: the page's one level 1 heading. Left out only where the lead or the panel holds it. */
  readonly title?: string;
  /** Keeps the title for assistive technology alone, where the panel leads with its own heading. */
  readonly titleHidden?: boolean;
  /** Names the visible title for a region it labels, and lets the screen move the focus to it. */
  readonly titleId?: string;
  readonly titleRef?: Ref<HTMLHeadingElement>;
  /** What the screen is about, for a hidden title: a level 2 heading in the title's place. */
  readonly heading?: string;
  /** The way back, before the title. */
  readonly back?: ReactNode;
  /** Controls at the end of the title row. */
  readonly actions?: ReactNode;
  /** A line under the title. */
  readonly note?: ReactNode;
  /** Figures and warnings beside the picture. */
  readonly lead?: ReactNode;
  readonly picture?: StagePicture;
  /** A control on the picture's lower right, such as the one that opens the interactive model. */
  readonly corner?: ReactNode;
  /** Says, wherever a picture is shown, that it is an illustration. */
  readonly illustration?: string;
  /** Names the part on the stage. Without it, only the illustration line shows. */
  readonly named?: boolean;
  /**
   * How much of a phone's screen the stage takes. "fill": what the panel under it leaves free.
   * "short": a fixed band with the picture. "band": the title row alone, and the picture only in
   * the column beside the panel, in a run and in setup.
   */
  readonly size?: "fill" | "short" | "band";
  /** Something in place of the picture, such as the interactive model. */
  readonly children?: ReactNode;
}

/**
 * The stage: the ground at the top of every screen. It carries the picture of the unit, the
 * screen's title, and the controls that leave the screen. Everything the diver reads closely or
 * types is on the panel under it. From 900 px the title row stands over the panel, and on Today and
 * in a run the scene (the figures and the picture) is a column to the right of both (AppShell's
 * `stage`), so every screen starts at the same edge.
 */
export function Stage({ title, titleHidden = false, titleId, titleRef, heading, back, actions, note, lead, corner, picture, illustration, named = false, size = "fill", children }: StageProps) {
  const tools = useContext(StageTools);
  const titled = title !== undefined && !titleHidden;
  // A titled screen that was opened from another has the way back in a row of its own.
  const stacked = titled && back !== undefined;
  const heading1 = titled && <h1 className="bf-stage__title" id={titleId} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h1>;
  const bar = back !== undefined || actions !== undefined || heading !== undefined || titled;
  return (
    <header className="bf-stage" data-bar={bar ? "" : undefined} data-corner={corner ? "" : undefined} data-has={children ? "content" : picture ? "picture" : undefined} data-lead={lead ? "" : undefined} data-size={size}>
      {titleHidden && <h1 className="bf-sr-only">{title}</h1>}
      {bar && (
        <div className="bf-stage__bar" data-tools={tools ? "" : undefined}>
          {back}
          {!stacked && heading1}
          {heading !== undefined && <h2 className="bf-stage__title">{heading}</h2>}
          {actions && <div className="bf-stage__actions">{actions}</div>}
          {tools && <div className="bf-stage__tools">{tools}</div>}
        </div>
      )}
      {stacked && heading1}
      {note && <p className="bf-stage__note">{note}</p>}
      <div className="bf-stage__scene">
        {lead && <div className="bf-stage__lead">{lead}</div>}
        {children ?? (picture && (
          <figure className="bf-stage__figure" data-grounded={picture.grounded ? "" : undefined} data-part={named ? "" : undefined}>
            <img alt="" className="bf-stage__picture" data-theme-only={picture.sunlight && "dark"} decoding="async" src={picture.src} />
            {picture.sunlight && <img alt="" className="bf-stage__picture" data-theme-only="light-hc" decoding="async" src={picture.sunlight} />}
            <figcaption className="bf-stage__caption">
              {named && <span className="bf-stage__name">{picture.label}</span>}
              {illustration && <span className="bf-stage__illustration">{illustration}</span>}
            </figcaption>
          </figure>
        ))}
        {corner && <div className="bf-stage__corner">{corner}</div>}
      </div>
    </header>
  );
}
