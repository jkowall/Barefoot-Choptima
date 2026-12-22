/** Build gas analysis. Derived from the existing field roles, never written to the run. */
import type { FieldDefinition } from "../checklists/types";
import { parseDecimal, type FieldInput } from "./values";

export type Cylinder = "oxygen" | "diluent" | "bailout2";
export type GasError = "oxygen-percent" | "helium-percent" | "missing-oxygen" | "total";
export type GasCaution = "calibration" | "below-calibration" | "anoxic" | "hypoxic" | "low" | "enriched";

export interface GasAnalysis {
  readonly cylinder: Cylinder;
  readonly fields: readonly FieldDefinition[];
  readonly oxygen?: string;
  readonly helium?: string;
  /** Only when both percentages were entered. A calculated balance, never a reading. */
  readonly balance?: string;
  readonly errors: readonly GasError[];
  readonly caution?: GasCaution;
}

const CYLINDERS = [
  { cylinder: "oxygen", o2: "oxygen-o2-percent" },
  { cylinder: "diluent", o2: "diluent-o2-percent", he: "diluent-he-percent" },
  { cylinder: "bailout2", o2: "bailout2-o2-percent", he: "bailout2-he-percent" },
] as const;

interface Percent {
  readonly units: bigint;
  readonly scale: bigint;
}

/** Compare the actual digits, including a decimal comma. A sum just above 100 must never round down to 100. */
function percent(raw: string): Percent | undefined {
  if (!parseDecimal(raw).ok) return undefined;
  const [whole = "", decimals = ""] = raw.split(/[.,]/);
  const units = BigInt(whole + decimals);
  const scale = 10n ** BigInt(decimals.length);
  return units < 0n || units > 100n * scale ? undefined : { units, scale };
}

/** The oxygen cylinder supplies the cell check. Only a missing record may use the historical default. */
export function analyzedFraction(raw: string): number | undefined {
  const value = percent(raw);
  if (!value || value.units === 0n) return undefined;
  const fraction = Number(raw.replace(",", ".") + "e-2");
  if (!(fraction > 0)) return undefined;
  // Never display a sub-100 analysis as a full-oxygen check, even beyond floating point precision.
  return fraction === 1 && value.units < 100n * value.scale ? 1 - Number.EPSILON / 2 : fraction;
}

function remainder(oxygen: Percent, helium: Percent): string | undefined {
  const scale = oxygen.scale > helium.scale ? oxygen.scale : helium.scale;
  const left = 100n * scale - oxygen.units * (scale / oxygen.scale) - helium.units * (scale / helium.scale);
  if (left < 0n) return undefined;
  const decimal = (left % scale).toString().padStart(scale.toString().length - 1, "0").replace(/0+$/, "");
  return (left / scale).toString() + (decimal ? "." + decimal : "");
}

/** These are app advisories, independent of the cell thresholds. See documentation/engine.md. */
function cautionFor(cylinder: Cylinder, { units, scale }: Percent): GasCaution | undefined {
  if (cylinder === "oxygen") {
    if (units < 70n * scale) return "below-calibration";
    if (units < 100n * scale) return "calibration";
  } else {
    if (units === 0n) return "anoxic";
    if (units < 16n * scale) return "hypoxic";
    if (units < 18n * scale) return "low";
    if (units > 21n * scale) return "enriched";
  }
  return undefined;
}

function reading(input: FieldInput | undefined): string | undefined {
  if (input === undefined) return undefined;
  if (input.kind !== "number" || input.unit !== "%") return "";
  return input.raw.trim() || undefined;
}

/** One group per cylinder, even while its fields are blank. A missing He analysis never implies zero He. */
export function analyzeGas(fields: readonly FieldDefinition[], values: Readonly<Record<string, FieldInput>>): GasAnalysis[] {
  const groups: GasAnalysis[] = [];
  for (const spec of CYLINDERS) {
    const o2 = fields.find((field) => field.role === spec.o2);
    if (!o2) continue;
    const he = "he" in spec ? fields.find((field) => field.role === spec.he) : undefined;
    const oxygen = reading(values[o2.id]);
    const helium = he && reading(values[he.id]);
    const errors: GasError[] = [];
    const oxygenValue = oxygen === undefined ? undefined : percent(oxygen);
    const heliumValue = helium === undefined ? undefined : percent(helium);
    const caution = oxygenValue ? cautionFor(spec.cylinder, oxygenValue) : undefined;
    const balance = oxygenValue && heliumValue ? remainder(oxygenValue, heliumValue) : undefined;
    if (oxygen !== undefined && (!oxygenValue || (spec.cylinder === "oxygen" && analyzedFraction(oxygen) === undefined))) errors.push("oxygen-percent");
    if (helium !== undefined && !heliumValue) errors.push("helium-percent");
    if (helium !== undefined && oxygen === undefined) errors.push("missing-oxygen");
    if (heliumValue && oxygenValue && balance === undefined) errors.push("total");
    groups.push({
      cylinder: spec.cylinder,
      fields: he ? [o2, he] : [o2],
      errors,
      ...(oxygen === undefined ? {} : { oxygen }),
      ...(helium === undefined ? {} : { helium }),
      ...(balance === undefined ? {} : { balance }),
      ...(caution && !errors.includes("oxygen-percent") ? { caution } : {}),
    });
  }
  return groups;
}
