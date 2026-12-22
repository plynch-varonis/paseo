import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AgentManager } from "./agent-manager.js";
import {
  buildPermissionAdvicePrompt,
  createPermissionAdvisor,
  generatePermissionAdviceWithHedgedWaterfall,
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
  constructor(private readonly extraProviders: string[] = []) {}

  async listProviders() {
    return [
      {
        provider: "cheap",
        status: "ready",
        enabled: true,
        models: [{ provider: "cheap", id: "cheap-model", label: "Cheap", isDefault: true }],
      },
      ...this.extraProviders.map((provider) => ({
        provider,
        status: "ready" as const,
        enabled: true,
        models: [{ provider, id: `${provider}-model`, label: provider, isDefault: true }],
      })),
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
  now?: () => number;
  snapshotProviders?: string[];
}) {
  const generations: PermissionAdviceGenerationInput[] = [];
  const generate = async (generationInput: PermissionAdviceGenerationInput) => {
    generations.push(generationInput);
    return input?.generate ? input.generate(generationInput) : ASSESSMENT;
  };
  const advisor = createPermissionAdvisor({
    manager: {} as AgentManager,
    providerSnapshotManager: new ProviderSnapshots(input?.snapshotProviders ?? []),
    readDaemonConfig: () => input?.config ?? config(),
    generate,
    ...(input?.concurrency !== undefined ? { concurrency: input.concurrency } : {}),
    ...(input?.now !== undefined ? { now: input.now } : {}),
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
      now: () => 1_000,
    });

    await advisor.advise(adviceInput());

    expect(generations).toHaveLength(1);
    expect(generations[0]?.provider).toEqual({ provider: "cheap", model: "cheap-model" });
    expect(generations[0]?.timeoutMs).toBe(5_000);
  });

  test("inherits metadata generation providers when advisor providers are not set", async () => {
    const { advisor, generations } = createHarness({
      config: config({
        metadataProviders: [{ provider: "cheap", model: "cheap-model" }],
      }),
    });

    await advisor.advise(adviceInput());

    expect(generations[0]?.provider).toEqual({ provider: "cheap", model: "cheap-model" });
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

describe("permission advice hedged waterfall", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    });
    return { promise, resolve, reject };
  }

  interface AttemptRecord {
    provider: string;
    timeoutMs: number;
    signal: AbortSignal;
  }

  function schedulerHarness(
    behaviors: Record<string, (attempt: AttemptRecord) => Promise<AgentPermissionAdviceAssessment>>,
  ) {
    const attempts: AttemptRecord[] = [];
    const generateOne = (input: {
      provider: { provider: string; model?: string };
      timeoutMs: number;
      signal: AbortSignal;
    }) => {
      const record: AttemptRecord = {
        provider: input.provider.provider,
        timeoutMs: input.timeoutMs,
        signal: input.signal,
      };
      attempts.push(record);
      const behavior = behaviors[input.provider.provider];
      if (!behavior) {
        throw new Error(`unexpected provider ${input.provider.provider}`);
      }
      return behavior(record);
    };
    return { attempts, generateOne };
  }

  const providers = [
    { provider: "first", model: "first-model" },
    { provider: "second", model: "second-model" },
  ];

  function run(
    generateOne: (input: {
      provider: { provider: string; model?: string };
      timeoutMs: number;
      signal: AbortSignal;
    }) => Promise<AgentPermissionAdviceAssessment>,
    input?: { timeoutMs?: number; signal?: AbortSignal },
  ) {
    return generatePermissionAdviceWithHedgedWaterfall({
      providers,
      timeoutMs: input?.timeoutMs ?? 8_000,
      signal: input?.signal ?? new AbortController().signal,
      generateOne,
    });
  }

  test("passes a single provider straight through with the full budget", async () => {
    const { attempts, generateOne } = schedulerHarness({
      first: () => Promise.resolve(ASSESSMENT),
    });

    const result = await generatePermissionAdviceWithHedgedWaterfall({
      providers: [providers[0]!],
      timeoutMs: 8_000,
      signal: new AbortController().signal,
      generateOne,
    });

    expect(result).toEqual(ASSESSMENT);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.timeoutMs).toBe(8_000);
  });

  test("never starts the fallback when the first provider answers before the hedge delay", async () => {
    const first = deferred<AgentPermissionAdviceAssessment>();
    const { attempts, generateOne } = schedulerHarness({
      first: () => first.promise,
    });

    const resultPromise = run(generateOne);
    await vi.advanceTimersByTimeAsync(1_000);
    first.resolve(ASSESSMENT);
    await expect(resultPromise).resolves.toEqual(ASSESSMENT);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.provider).toBe("first");
  });

  test("joins a silent provider with the fallback at the hedge delay and resolves with whichever answers first", async () => {
    const first = deferred<AgentPermissionAdviceAssessment>();
    const second = deferred<AgentPermissionAdviceAssessment>();
    const { attempts, generateOne } = schedulerHarness({
      first: () => first.promise,
      second: () => second.promise,
    });

    const resultPromise = run(generateOne);
    expect(attempts).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(3_999);
    expect(attempts).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(attempts).toHaveLength(2);
    expect(attempts[1]?.provider).toBe("second");

    second.resolve(ASSESSMENT);
    await expect(resultPromise).resolves.toEqual(ASSESSMENT);
    expect(attempts[0]?.signal.aborted).toBe(true);
    first.reject(new Error("late loser failure"));
    await Promise.resolve();
  });

  test("gives the hedged fallback only the remaining budget", async () => {
    const first = deferred<AgentPermissionAdviceAssessment>();
    const second = deferred<AgentPermissionAdviceAssessment>();
    const { attempts, generateOne } = schedulerHarness({
      first: () => first.promise,
      second: () => second.promise,
    });

    const resultPromise = run(generateOne);
    await vi.advanceTimersByTimeAsync(4_000);

    expect(attempts[0]?.timeoutMs).toBe(8_000);
    expect(attempts[1]?.timeoutMs).toBe(4_000);

    second.resolve(ASSESSMENT);
    await expect(resultPromise).resolves.toEqual(ASSESSMENT);
  });

  test("rejects at the shared deadline even when providers never settle", async () => {
    const never = () => new Promise<AgentPermissionAdviceAssessment>(() => {});
    const { attempts, generateOne } = schedulerHarness({
      first: never,
      second: never,
    });

    const resultPromise = run(generateOne);
    const assertion = expect(resultPromise).rejects.toMatchObject({
      name: "PermissionAdviceGenerationError",
      attempts: [
        { provider: "first", error: "timed out after 8000ms" },
        { provider: "second", error: "timed out after 8000ms" },
      ],
    });

    await vi.advanceTimersByTimeAsync(8_000);
    await assertion;
    expect(attempts[0]?.signal.aborted).toBe(true);
    expect(attempts[1]?.signal.aborted).toBe(true);
  });

  test("advances immediately to the next provider when one fails with nothing else in flight", async () => {
    const first = deferred<AgentPermissionAdviceAssessment>();
    const { attempts, generateOne } = schedulerHarness({
      first: () => first.promise,
      second: () => Promise.resolve(ASSESSMENT),
    });

    const resultPromise = run(generateOne);
    await vi.advanceTimersByTimeAsync(500);
    expect(attempts).toHaveLength(1);

    first.reject(new Error("provider down"));
    await vi.advanceTimersByTimeAsync(0);

    expect(attempts).toHaveLength(2);
    expect(attempts[1]?.provider).toBe("second");
    await expect(resultPromise).resolves.toEqual(ASSESSMENT);
  });

  test("rejects with an aggregated error when every provider fails", async () => {
    const first = deferred<AgentPermissionAdviceAssessment>();
    const second = deferred<AgentPermissionAdviceAssessment>();
    const { generateOne } = schedulerHarness({
      first: () => first.promise,
      second: () => second.promise,
    });

    const resultPromise = run(generateOne);
    const assertion = expect(resultPromise).rejects.toMatchObject({
      name: "PermissionAdviceGenerationError",
      attempts: [
        { provider: "first", model: "first-model", error: "first broke" },
        { provider: "second", model: "second-model", error: "second broke" },
      ],
    });
    first.reject(new Error("first broke"));
    await vi.advanceTimersByTimeAsync(0);
    second.reject(new Error("second broke"));
    await assertion;
  });

  test("keeps waiting for an in-flight fallback instead of failing with the first error", async () => {
    const first = deferred<AgentPermissionAdviceAssessment>();
    const second = deferred<AgentPermissionAdviceAssessment>();
    const { generateOne } = schedulerHarness({
      first: () => first.promise,
      second: () => second.promise,
    });

    const resultPromise = run(generateOne);
    await vi.advanceTimersByTimeAsync(4_000);
    first.reject(new Error("first broke"));
    await vi.advanceTimersByTimeAsync(0);

    let settled = false;
    void resultPromise.then(
      () => {
        settled = true;
        return undefined;
      },
      () => {
        settled = true;
        return undefined;
      },
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);

    second.resolve(ASSESSMENT);
    await expect(resultPromise).resolves.toEqual(ASSESSMENT);
  });

  test("aborts in-flight attempts and rejects when the caller cancels", async () => {
    const never = () => new Promise<AgentPermissionAdviceAssessment>(() => {});
    const { attempts, generateOne } = schedulerHarness({
      first: never,
      second: never,
    });
    const controller = new AbortController();

    const resultPromise = run(generateOne, { signal: controller.signal });
    const assertion = expect(resultPromise).rejects.toMatchObject({
      name: "PermissionAdviceAbortError",
    });
    controller.abort();
    await assertion;
    expect(attempts[0]?.signal.aborted).toBe(true);
  });

  test("integrates with the advisor so a hung first provider still produces advice", async () => {
    const second = deferred<AgentPermissionAdviceAssessment>();
    const { advisor, generations } = createHarness({
      config: config({
        advisorProviders: [
          { provider: "cheap", model: "cheap-model" },
          { provider: "other", model: "other-model" },
        ],
        timeoutMs: 2_000,
      }),
      snapshotProviders: ["other"],
      generate: (generationInput) => {
        if (generationInput.provider.provider === "cheap") {
          return new Promise<AgentPermissionAdviceAssessment>(() => {});
        }
        return second.promise;
      },
    });

    const resultPromise = advisor.advise(adviceInput());
    await vi.advanceTimersByTimeAsync(0);
    expect(generations).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(generations).toHaveLength(2);
    expect(generations[1]?.provider).toEqual({ provider: "other", model: "other-model" });

    second.resolve(ASSESSMENT);
    const result = await resultPromise;
    expect(result.advice).toEqual(ASSESSMENT);
  });
});
