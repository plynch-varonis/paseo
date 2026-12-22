---
title: Permission advisor
description: How Paseo generates advisory risk assessments for tool approval prompts, and how to configure the models it uses.
nav: Permission advisor
order: 18
category: Features
---

# Permission advisor

Permission advisor adds an AI-generated assessment to tool approval prompts. It helps you scan requests quickly when an agent asks to run a command, edit files, use the network, or perform another action that needs your decision.

The assessment is advisory. Paseo never approves or denies a request because of it, and the approval prompt does not wait for generation before opening.

## What it assesses

The advisor summarizes what the action touches and classifies:

- whether it reads, writes, executes code, or uses the network
- whether it appears necessary for the current task
- whether it is reversible
- whether it is on-topic for your recent instructions
- whether it may affect production systems
- whether it bypasses a normal means of access
- its overall risk

It then recommends **allow**, **review**, or **deny**, with a short rationale. Treat the recommendation as a second pair of eyes, not as proof that the action is safe.

## Enable it

Open **Settings → Host → Workspaces** and enable **Permission advisor**. It is off by default.

When a visible agent asks for tool approval, Paseo generates advice in the background. Identical recent requests reuse the cached assessment. If generation fails or takes too long, the approval prompt remains usable without the panel.

## Choose models and timeout

Without extra configuration, the advisor uses the metadata-generation model list. When that list is empty, Paseo uses its automatic cheap-model waterfall and finally falls back to the model selected for the agent. See [Metadata generation](/docs/configuration#metadata-generation) for that waterfall.

To choose advisor-specific models, edit `agents.permissionAdvisor` in `~/.paseo/config.json`:

```json
{
  "agents": {
    "permissionAdvisor": {
      "enabled": true,
      "providers": [
        { "provider": "claude", "model": "claude-haiku-4-5-20251001", "thinkingOptionId": "low" },
        { "provider": "opencode" }
      ],
      "timeoutMs": 8000
    }
  }
}
```

A non-empty `providers` list is manual: Paseo tries only those entries, in order. An empty list means automatic, even when metadata generation has its own manual list. Omit `providers` to inherit the metadata-generation list.

`timeoutMs` is the deadline for the whole provider waterfall, from 1,000 to 30,000 milliseconds. The default is 8,000. Direct file edits apply on `paseo reload`.

Providers run as a hedged waterfall. The first provider starts alone; if it has not answered within half the budget (at most 5 seconds), the next provider joins in parallel instead of waiting for it to fail. A provider that fails quickly hands off to the next one immediately. The first valid answer wins, slower attempts are canceled, and the total wait never exceeds `timeoutMs`. A hung first provider therefore cannot starve the fallbacks, but a slow one may cost an extra generation on the fallback it overlaps.

## Privacy and limits

The advisor sends the working directory, repository and workspace context, the pending tool call details, and recent user messages to the selected model providers. Paseo truncates large values and redacts common token formats before generation, but redaction is best-effort. Do not enable the advisor for work where those details cannot leave the machine or go to the configured provider.

The model sees only a bounded excerpt of the request and conversation. It can miss context, misread a command, or label a dangerous action incorrectly. The assessment explains a recommendation; it does not make the decision for you.
