export type AdviceFactTone = "warning" | "danger" | null;

// Severity lives on the value, never the label: benign answers stay quiet so the
// few facts that argue for caution are the ones that stand out. Descriptive
// dimensions (touches, effect) carry no judgment and are never colored.
const ADVICE_FACT_TONES: Record<string, Record<string, Exclude<AdviceFactTone, null>>> = {
  necessity: {
    unnecessary: "warning",
  },
  reversibility: {
    hard_to_reverse: "warning",
    irreversible: "danger",
  },
  taskRelevance: {
    off_topic: "danger",
  },
  productionImpact: {
    possible: "warning",
    likely: "danger",
  },
  accessBypass: {
    possible: "warning",
    yes: "danger",
  },
  risk: {
    medium: "warning",
    high: "danger",
  },
};

export function adviceFactTone(dimension: string, value: string): AdviceFactTone {
  return ADVICE_FACT_TONES[dimension]?.[value] ?? null;
}
