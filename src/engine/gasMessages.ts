/** App advisories for Build. Pinned with the other alerts. Sources in documentation/engine.md. */
import type { Cylinder, GasAnalysis, GasCaution, GasError } from "./gas";

const NAMES: Record<Cylinder, string> = {
  oxygen: "Oxygen cylinder",
  diluent: "Bailout 1 (diluent)",
  bailout2: "Bailout 2",
};

const ERRORS: Record<GasError, string> = {
  "oxygen-percent": "O₂ must be between 0% and 100%.",
  "helium-percent": "He must be between 0% and 100%.",
  "missing-oxygen": "The helium reading has no matching O₂ analysis.",
  total: "O₂ and He add up to more than 100%.",
};

const CAUTIONS: Record<GasCaution, { title: string; risk: string; detail: string }> = {
  "below-calibration": {
    title: "Below the controller calibration minimum",
    risk: "This reading is below the 70% O₂ minimum Dive Rite gives for controller calibration.",
    detail: "An incorrect calibration can cause the displayed oxygen pressure to differ from the actual pressure of oxygen in the loop. The app cannot verify the cylinder or the controller settings.",
  },
  calibration: {
    title: "Calibration gas below 100% O₂",
    risk: "A mismatch with the calibration setting can skew the displayed oxygen pressure.",
    detail: "Dive Rite recommends 100% O₂ for calibration when available. The controller uses its calibration O₂ setting. The LED HUD assumes 100% O₂.",
  },
  anoxic: {
    title: "Anoxic mix",
    risk: "The entered mix contains 0% O₂. Breathing it directly can cause loss of consciousness.",
    detail: "This is the cylinder analysis. It does not measure oxygen in the breathing loop.",
  },
  hypoxic: {
    title: "Hypoxic mix",
    risk: "Below 16% O₂, breathing this gas directly at the surface or in shallow water can cause loss of consciousness without warning.",
    detail: "Oxygen pressure falls as you ascend. Check the planned open-circuit bailout gases and switch depths. The cylinder analysis does not measure loop oxygen.",
  },
  low: {
    title: "Low oxygen for surface use (below 18% O₂)",
    risk: "This gas may be hypoxic when breathed directly at the surface.",
    detail: "The 18% threshold is an app precaution. Oxygen pressure depends on ambient pressure, including altitude. The threshold does not establish a breathing limit.",
  },
  enriched: {
    title: "Oxygen-enriched mix",
    risk: "Above 21% O₂, breathing this mix directly at depth can increase the risk of oxygen toxicity.",
    detail: "Oxygen pressure rises with depth. Excessive oxygen pressure can cause seizures. Check the planned switch depth and oxygen limits for this cylinder.",
  },
};

export interface GasMessage {
  readonly severity: "alert" | "caution";
  readonly title: string;
  readonly risk: string;
  readonly detail?: string;
}

export const GAS_ENTRY_ERROR = "Check the gas percentages before recording this step.";
export const GAS_SCOPE = "These app cautions cannot tell you whether you can breathe a mix at a given depth.";

export function describeGas(group: GasAnalysis) {
  const { cylinder, oxygen, helium, balance, errors, caution } = group;
  const name = NAMES[cylinder];
  const messages: GasMessage[] = [];
  for (const error of errors) {
    const risk = error === "oxygen-percent" && cylinder === "oxygen"
      ? "O₂ in the oxygen cylinder must be above 0% and at most 100%."
      : ERRORS[error];
    messages.push({ severity: error === "missing-oxygen" ? "caution" : "alert", title: name + " · Check analysis", risk });
  }
  if (caution) {
    const { title, risk, detail } = CAUTIONS[caution];
    messages.push({ severity: "caution", title: name + " · " + title, risk, detail });
  }
  const mix = [
    ...(oxygen ? [oxygen + "% O₂"] : []),
    ...(helium ? [helium + "% He"] : []),
    ...(balance === undefined ? [] : [balance + "% balance (estimated N₂)"]),
  ].join(" · ");
  return { mix, messages };
}
