/**
 * The other Barefoot apps. Plain links that open in a new tab: this app sends them nothing and
 * reads nothing back. Passing gas data between the apps waits for a format all three agree on.
 */
import blenderBadge from "./badges/blender.webp";
import choptimaBadge from "./badges/choptima.webp";
import plannerBadge from "./badges/planner.webp";
import { APP_NAME, SIBLINGS } from "./words";

/** The user guide on the documentation site. */
export const GUIDE_URL = "https://jkowall.github.io/Barefoot-Choptima/guide/getting-started";

export const BLENDER_URL = "https://trimix-blender.com/";
export const PLANNER_URL = "https://planner.barefootdive.app/";

export const SIBLING_APPS = [
  { name: SIBLINGS.blenderName, purpose: SIBLINGS.blenderPurpose, href: BLENDER_URL },
  { name: SIBLINGS.plannerName, purpose: SIBLINGS.plannerPurpose, href: PLANNER_URL },
] as const;

export interface BarefootApp {
  readonly name: string;
  readonly short: string;
  readonly does?: string;
  readonly badge: string;
  /** Left out for this app. */
  readonly href?: string;
}

/** The family, this app first, for the app switcher. */
export const BAREFOOT_APPS: readonly BarefootApp[] = [
  { name: APP_NAME, short: SIBLINGS.choptimaShort, badge: choptimaBadge },
  { name: SIBLINGS.blenderName, short: SIBLINGS.blenderShort, does: SIBLINGS.blenderDoes, badge: blenderBadge, href: BLENDER_URL },
  { name: SIBLINGS.plannerName, short: SIBLINGS.plannerShort, does: SIBLINGS.plannerDoes, badge: plannerBadge, href: PLANNER_URL },
];
