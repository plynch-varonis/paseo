import { describe, expect, test } from "vitest";

import type { AgentManager } from "./agent-manager.js";
import {
  buildPermissionAdvicePrompt,
  createPermissionAdvisor,
  PermissionAdvisorDisabledError,
  type PermissionAdviceGenerationInput,
  type PermissionAdviceRequestInput,
  type PermissionAdvisorDaemonConfig,
} from "./permission-advisor.js";
import type {
  AgentPermissionAdviceAssessment,
  AgentPermissionRequest,
  ProviderSnapshotEntry,
} from "./agent-sdk-types.js";

const ASSESSMENT: AgentPermissionAdviceAssessment = {
  summary: "Runs a shell command in the repository.",
  touches: ["/repo", "npm"],
  effect: "execute",
  necessity: "unclear",
  reversibility: "unknown",
  taskRelevance: "on_topic",
  productionImpact: "none",
  accessBypass: "no",
  risk: "medium",
  recommendation: "review",
  rationale: "Shell commands can have side effects that are not visible from the command text.",
};

class ProviderSnapshots {
  async listProviders() {
    return [
      {
        provider: "cheap",
        status: "ready",
        enabled: true,
        models: [{ provider: "cheap", id: "cheap-model", label: "Cheap", isDefault: true }],
      },
    ] satisfies ProviderSnapshotEntry[];
  }
}

function request(input?: Partial<AgentPermissionRequest>): AgentPermissionRequest {
  return {
    id: "perm-1",
    provider: "codex",
    name: "shell",
    kind: "tool",
    title: "Run shell command",
    input: { command: "npm test" },
    ...input,
  };
}

function adviceInput(input?: {
  request?: AgentPermissionRequest;
  recentUserMessages?: string[];
}): PermissionAdviceRequestInput {
  return {
    target: {
      provider: "codex",
      cwd: "/repo",
      title: "Implement feature",
      model: "expensive-model",
      recentUserMessages: input?.recentUserMessages ?? ["Implement the feature"],
    },
    request: input?.request ?? request(),
  };
}

function config(input?: {
  advisorProviders?: Array<{ provider: string; model?: string }>;
  metadataProviders?: Array<{ provider: string; model?: string }>;
  timeoutMs?: number;
}): PermissionAdvisorDaemonConfig {
  return {
    metadataGeneration: {
      providers: input?.metadataProviders ?? [],
    },
    permissionAdvisor: {
      enabled: true,
      ...(input?.advisorProviders ? { providers: input.advisorProviders } : {}),
      ...(input?.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
    },
  };
}

function createHarness(input?: {
  config?: PermissionAdvisorDaemonConfig;
  generate?: (input: PermissionAdviceGenerationInput) => Promise<AgentPermissionAdviceAssessment>;
  concurrency?: number;
}) {
  const generations: PermissionAdviceGenerationInput[] = [];
  const generate = async (generationInput: PermissionAdviceGenerationInput) => {
    generations.push(generationInput);
    return input?.generate ? input.generate(generationInput) : ASSESSMENT;
  };
  const advisor = createPermissionAdvisor({
    manager: {} as AgentManager,
    providerSnapshotManager: new ProviderSnapshots(),
    readDaemonConfig: () => input?.config ?? config(),
    generate,
    ...(input?.concurrency !== undefined ? { concurrency: input.concurrency } : {}),
  });
  return { advisor, generations };
}

describe("permission advisor", () => {
  test("rejects generation while disabled", async () => {
    const { advisor, generations } = createHarness({
      config: {
        metadataGeneration: { providers: [] },
        permissionAdvisor: { enabled: false },
      },
    });

    await expect(advisor.advise(adviceInput())).rejects.toBeInstanceOf(
      PermissionAdvisorDisabledError,
    );
    expect(generations).toEqual([]);
  });

  test("redacts obvious secrets and omits provider-owned raw metadata from the prompt", () => {
    const secretToken = "sk-testsecretvalue123";
    const bearerToken = "bearer-secret-value-123";
    const opaquePassword = "correct-horse-battery-staple";
    const prompt = buildPermissionAdvicePrompt(
      adviceInput({
        recentUserMessages: [`Use API_KEY=${secretToken} only for this test`],
        request: request({
          input: {
            command: `curl -H 'Authorization: Bearer ${bearerToken}' https://example.test`,
            apiKey: secretToken,
            credentials: { password: opaquePassword },
          },
          metadata: {
            rawRequest: { secretToken, bearerToken },
          },
        }),
      }),
    );

    expect(prompt).not.toContain(secretToken);
    expect(prompt).not.toContain(bearerToken);
    expect(prompt).not.toContain(opaquePassword);
    expect(prompt).not.toContain("rawRequest");
    expect(prompt).toContain("[redacted]");
  });

  test("uses advisor providers and timeout when configured", async () => {
    const { advisor, generations } = createHarness({
      config: config({
        advisorProviders: [{ provider: "cheap", model: "cheap-model" }],
        metadataProviders: [{ provider: "other", model: "other-model" }],
        timeoutMs: 5_000,
      }),
    });

    await advisor.advise(adviceInput());

    expect(generations).toHaveLength(1);
    expect(generations[0]?.providers).toEqual([{ provider: "cheap", model: "cheap-model" }]);
    expect(generations[0]?.timeoutMs).toBe(5_000);
  });

  test("inherits metadata generation providers when advisor providers are not set", async () => {
    const { advisor, generations } = createHarness({
      config: config({
        metadataProviders: [{ provider: "cheap", model: "cheap-model" }],
      }),
    });

    await advisor.advise(adviceInput());

    expect(generations[0]?.providers).toEqual([{ provider: "cheap", model: "cheap-model" }]);
  });

  test("caches identical request evidence instead of generating twice", async () => {
    const { advisor, generations } = createHarness();
    const input = adviceInput();

    const first = await advisor.advise(input);
    const second = await advisor.advise(input);

    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.advice).toEqual(ASSESSMENT);
    expect(second.advice).toEqual(ASSESSMENT);
    expect(generations).toHaveLength(1);
  });

  test("dedupes concurrent generations for identical request evidence", async () => {
    let finish: (() => void) | undefined;
    const { advisor, generations } = createHarness({
      generate: () =>
        new Promise<AgentPermissionAdviceAssessment>((resolve) => {
          finish = () => resolve(ASSESSMENT);
        }),
    });
    const firstInput = adviceInput({ request: request({ id: "first" }) });
    const secondInput = adviceInput({ request: request({ id: "second" }) });

    const first = advisor.advise(firstInput);
    const second = advisor.advise(secondInput);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(generations).toHaveLength(1);
    finish?.();
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult.fingerprint).toBe(secondResult.fingerprint);
    expect(firstResult.advice).toEqual(ASSESSMENT);
    expect(secondResult.advice).toEqual(ASSESSMENT);
  });

  test("limits concurrent uncached generations", async () => {
    const started: string[] = [];
    const finishers = new Map<string, () => void>();
    const { advisor } = createHarness({
      concurrency: 1,
      generate: (generationInput) => {
        const key = generationInput.prompt.includes("first-command") ? "first" : "second";
        started.push(key);
        return new Promise<AgentPermissionAdviceAssessment>((resolve) => {
          finishers.set(key, () => resolve(ASSESSMENT));
        });
      },
    });

    const first = advisor.advise(
      adviceInput({ request: request({ id: "first", input: { command: "first-command" } }) }),
    );
    const second = advisor.advise(
      adviceInput({ request: request({ id: "second", input: { command: "second-command" } }) }),
    );

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(started).toEqual(["first"]);
    finishers.get("first")?.();
    await first;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(started).toEqual(["first", "second"]);
    finishers.get("second")?.();
    await second;
  });
});
