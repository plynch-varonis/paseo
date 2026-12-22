import { describe, expect, it } from "vitest";

import { adviceFactTone } from "./permission-advice-facts";

describe("adviceFactTone", () => {
  it("colors only the values that argue for caution", () => {
    expect(adviceFactTone("risk", "high")).toBe("danger");
    expect(adviceFactTone("risk", "medium")).toBe("warning");
    expect(adviceFactTone("reversibility", "irreversible")).toBe("danger");
    expect(adviceFactTone("reversibility", "hard_to_reverse")).toBe("warning");
    expect(adviceFactTone("productionImpact", "likely")).toBe("danger");
    expect(adviceFactTone("productionImpact", "possible")).toBe("warning");
    expect(adviceFactTone("accessBypass", "yes")).toBe("danger");
    expect(adviceFactTone("accessBypass", "possible")).toBe("warning");
    expect(adviceFactTone("taskRelevance", "off_topic")).toBe("danger");
    expect(adviceFactTone("necessity", "unnecessary")).toBe("warning");
  });

  it("leaves benign and unknown values quiet", () => {
    expect(adviceFactTone("risk", "low")).toBeNull();
    expect(adviceFactTone("risk", "unknown")).toBeNull();
    expect(adviceFactTone("reversibility", "reversible")).toBeNull();
    expect(adviceFactTone("reversibility", "unknown")).toBeNull();
    expect(adviceFactTone("productionImpact", "none")).toBeNull();
    expect(adviceFactTone("accessBypass", "no")).toBeNull();
    expect(adviceFactTone("taskRelevance", "on_topic")).toBeNull();
    expect(adviceFactTone("necessity", "needed")).toBeNull();
    expect(adviceFactTone("necessity", "unclear")).toBeNull();
  });

  it("never colors descriptive dimensions", () => {
    expect(adviceFactTone("effect", "execute")).toBeNull();
    expect(adviceFactTone("effect", "network")).toBeNull();
    expect(adviceFactTone("touches", "anything")).toBeNull();
  });
});
