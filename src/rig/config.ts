/** The one equipment preview the diver last chose. No camera, tray, or dive data. */
export interface Cylinder {
  readonly material: "steel" | "aluminum";
  readonly size: 50 | 80 | 100;
}
export type Media = "cartridge" | "granular";
export const mediaNames = { cartridge: "Cartridge", granular: "Granular" };
export const unitChoices = {
  oxygen: { AL13: "AL13", AL20: "AL20", LP13: "Steel LP13", LP15: "Steel LP15", LP27: "Steel LP27", HP32: "Steel HP32", offboard: "Offboard" },
  fitting: { lp: "Standard LP inflator", qc6: "QC-6" },
  controller: { petrel3: "Petrel 3", nerd2: "NERD 2" },
  display: { hud: "LED HUD", nerd2: "NERD 2 monitor" },
  bagColor: { black: "Black SuperFabric", red: "Red", blue: "Blue", olive: "Olive drab", pink: "Pink", white: "White" },
};
export type UnitOptions = { readonly [K in keyof typeof unitChoices]: keyof typeof unitChoices[K] } & {
  readonly skidPlate: boolean;
  readonly scooterRing: boolean;
};
export const defaultUnit: UnitOptions = {
  oxygen: "AL13", fitting: "lp", controller: "petrel3", display: "hud", bagColor: "black",
  skidPlate: false, scooterRing: false,
};

function isUnit(value: unknown): value is UnitOptions {
  if (!value || typeof value !== "object") return false;
  const unit = value as Partial<UnitOptions>;
  return typeof unit.skidPlate === "boolean" && typeof unit.scooterRing === "boolean" &&
    (Object.keys(unitChoices) as (keyof typeof unitChoices)[]).every(key => {
      const option = unit[key];
      return typeof option === "string" && Object.hasOwn(unitChoices[key], option);
    });
}

export interface Rig {
  readonly media?: Media;
  readonly unit?: UnitOptions;
  readonly mount: "single" | "doubles" | "sidemount";
  readonly manifold: boolean;
  readonly matched: boolean;
  readonly left: Cylinder;
  readonly right: Cylinder;
  readonly bcd: keyof typeof bcdNames;
  /** Regulators on the back-gas or sidemount cylinders. Absent means shown; false hides them. */
  readonly regulators?: boolean;
  /** Slung bailout or stage cylinders on the diver's left, at most `MAX_STAGES`. Absent means none. */
  readonly stages?: readonly Stage[];
  /** What the diver calls this setup. Absent until they name it or save a second one. */
  readonly name?: string;
  /** The diver's other setups, kept whole beside the one in use, so all of them merge as one value. */
  readonly others?: readonly SavedRig[];
}

/** A setup that is kept but not in use. */
export type SavedRig = Omit<Rig, "name" | "others"> & { readonly name: string };
export const MAX_SETUPS = 10;
export const SETUP_NAME_MAX = 30;
/** What an unnamed setup is called. */
export const DEFAULT_SETUP_NAME = "My rig";

/** A slung bailout or stage cylinder: an aluminum size and the gas label the diver types. */
export interface Stage {
  readonly size: 40 | 80;
  /** The diver's own text for the label band, at most `STAGE_LABEL_MAX` characters. Never parsed. */
  readonly label: string;
}
export const MAX_STAGES = 3;
export const STAGE_LABEL_MAX = 12;

// Aluminum stage bodies, diameter and length in inches. Sources in documentation/rig.md.
const stageBodies = { 40: ["AL40", 5.25, 24.9], 80: ["AL80", 7.25, 25.90] } as const;

export function stageProfile(size: Stage["size"]) {
  const [name, diameter, length] = stageBodies[size];
  return { name, diameter: diameter * 0.0254, length: length * 0.0254 };
}

function isStage(value: unknown): value is Stage {
  if (typeof value !== "object" || value === null) return false;
  const stage = value as Partial<Stage>;
  return (stage.size === 40 || stage.size === 80) && typeof stage.label === "string" &&
    stage.label.length <= STAGE_LABEL_MAX && stage.label === stage.label.trim();
}

export const bcdNames = {
  wing: "Backplate & wing", halcyon: "Halcyon · Blue carbon plate",
  jacket: "Jacket", backInflate: "Back inflate", sidemount: "Sidemount harness",
};
const lp50: Cylinder = { material: "steel", size: 50 };
export const initialRig: Rig = {
  mount: "doubles", manifold: false, matched: true, left: lp50, right: lp50, bcd: "wing",
};

// Reference body diameters and lengths in inches. Sources in documentation/rig.md.
const bodies = {
  steel: { 50: ["LP50", 5.51, 25.20], 80: ["HP80", 7.24, 20.87], 100: ["HP100", 7.24, 25.39] },
  aluminum: { 50: ["AL50", 6.89, 19.40], 80: ["AL80", 7.25, 25.90], 100: ["AL100", 7.99, 26.93] },
} as const;

export function profile({ material, size }: Cylinder) {
  const [name, diameter, length] = bodies[material][size];
  return { name, diameter: diameter * 0.0254, length: length * 0.0254 };
}

export function rigLabel(rig: Rig): string {
  const left = profile(rig.left).name;
  const right = profile(rig.right).name;
  if (rig.mount === "single") return "Single · " + left;
  const mount = rig.mount === "sidemount" ? "Sidemount" : rig.manifold ? "Manifolded doubles" : "Independent doubles";
  return mount + " · " + (left === right ? "2 × " + left : "L " + left + " / R " + right);
}

function isCylinder(c: unknown): c is Cylinder {
  return typeof c === "object" && c !== null && "material" in c && "size" in c &&
    (c.material === "steel" || c.material === "aluminum") && (c.size === 50 || c.size === 80 || c.size === 100);
}

function isSetupName(value: unknown): value is string {
  return typeof value === "string" && value !== "" && value === value.trim() && value.length <= SETUP_NAME_MAX;
}

/** The rig in use with every setup beside it. A setup beside it holds none of its own. */
export function isRig(value: unknown): value is Rig {
  if (!isOneRig(value)) return false;
  const { name, others } = value;
  return (name === undefined || isSetupName(name)) &&
    (others === undefined || (Array.isArray(others) && others.length < MAX_SETUPS &&
      others.every(other => isOneRig(other) && isSetupName(other.name) && other.others === undefined)));
}

function isOneRig(value: unknown): value is Rig {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<Rig>;
  return (v.mount === "single" || v.mount === "doubles" || v.mount === "sidemount") &&
    (v.unit === undefined || isUnit(v.unit)) &&
    (v.media === undefined || v.media === "cartridge" || v.media === "granular") &&
    typeof v.bcd === "string" && Object.hasOwn(bcdNames, v.bcd) &&
    (v.regulators === undefined || typeof v.regulators === "boolean") &&
    (v.stages === undefined || (Array.isArray(v.stages) && v.stages.length <= MAX_STAGES && v.stages.every(isStage))) &&
    typeof v.manifold === "boolean" && (!v.manifold || v.mount === "doubles") &&
    typeof v.matched === "boolean" && isCylinder(v.left) && isCylinder(v.right) &&
    (v.matched ? v.left.material === v.right.material && v.left.size === v.right.size : v.mount !== "single" && !v.manifold);
}

export type Side = "left" | "right";
export function matchTo(rig: Rig, side: Side): Rig {
  return { ...rig, left: rig[side], right: rig[side], matched: true };
}
export function setCylinder(rig: Rig, side: Side, cylinder: Cylinder): Rig {
  return rig.matched ? { ...rig, left: cylinder, right: cylinder } : { ...rig, [side]: cylinder };
}

export type Layout = "single" | "manifold" | "independent" | "sidemount";
export function layout(rig: Rig): Layout {
  return rig.mount === "doubles" ? (rig.manifold ? "manifold" : "independent") : rig.mount;
}
export function changeLayout(rig: Rig, target: Layout): Rig {
  const mount = target === "independent" || target === "manifold" ? "doubles" : target;
  const bcd = mount === "sidemount" ? "sidemount" : rig.bcd === "sidemount" ? "wing" : rig.bcd;
  return { ...matchTo(rig, "left"), bcd, manifold: target === "manifold", mount };
}
