/**
 * The other Barefoot apps. Plain links that open in a new tab: this app sends them nothing and
 * reads nothing back. Passing gas data between the apps waits for a format all three agree on.
 */
import { SIBLINGS } from "./words";

export const BLENDER_URL = "https://trimix-blender.com/";
export const PLANNER_URL = "https://planner.barefootdive.app/";

export const SIBLING_APPS = [
  { name: SIBLINGS.blenderName, purpose: SIBLINGS.blenderPurpose, href: BLENDER_URL },
  { name: SIBLINGS.plannerName, purpose: SIBLINGS.plannerPurpose, href: PLANNER_URL },
] as const;
