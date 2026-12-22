---
title: 权限顾问
description: Paseo 如何为工具审批提示生成咨询性风险评估，以及如何配置所使用的模型。
nav: 权限顾问
---

# 权限顾问 {#permission-advisor}

权限顾问会在工具审批提示中加入 AI 生成的评估。当 Agent 请求运行命令、编辑文件、使用网络或执行其他需要你决定的操作时，它能帮助你快速扫清请求要点。

评估仅供参考。Paseo 不会因为它批准或拒绝请求，审批提示也不会等待生成完成才打开。

## 评估内容 {#what-it-assesses}

权限顾问会总结操作影响的对象，并分类判断：

- 它会读取、写入、执行代码还是使用网络
- 它看起来是否是当前任务所需
- 它是否可撤销
- 它是否符合你最近的指示
- 它是否可能影响生产系统
- 它是否绕过正常访问方式
- 它的总体风险

随后它会给出 **allow**、**review** 或 **deny** 建议，并附上简短理由。请把建议当作第二双眼睛，而不是操作安全的证明。

## 启用 {#enable-it}

打开 **设置 → 主机 → 工作区**，启用 **权限顾问**。它默认关闭。

当可见 Agent 请求工具审批时，Paseo 会在后台生成建议。最近出现过的相同请求会复用缓存评估。如果生成失败或耗时过长，审批提示仍可正常使用，只是不显示该面板。

## 选择模型和超时时间 {#choose-models-and-timeout}

没有额外配置时，权限顾问使用 metadata generation 的模型列表。如果该列表为空，Paseo 会使用自动的低成本模型瀑布，最后回退到 Agent 当前选择的模型。请参阅[元数据生成](/docs/configuration#metadata-generation)了解该瀑布。

要为权限顾问单独选择模型，编辑 `~/.paseo/config.json` 中的 `agents.permissionAdvisor`：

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

非空 `providers` 列表表示手动模式：Paseo 只按顺序尝试这些条目。空列表表示自动模式，即使 metadata generation 有自己的手动列表也是如此。省略 `providers` 则会继承 metadata generation 列表。

`timeoutMs` 是整个 Provider 瀑布的截止时间，范围为 1,000 到 30,000 毫秒。默认值为 8,000。直接编辑文件后运行 `paseo reload` 即可生效。

## 隐私和限制 {#privacy-and-limits}

权限顾问会将工作目录、仓库和工作区上下文、待审批工具调用详情以及最近的用户消息发送给所选模型 Provider。Paseo 会截断过大的值，并在生成前遮盖常见令牌格式，但遮盖只是尽力而为。如果这些详情不能离开本机或不能发送给已配置 Provider，请不要启用权限顾问。

模型只能看到请求和对话的有限摘录。它可能遗漏上下文、误解命令，或错误标记危险操作。评估用于解释建议；决定仍由你作出。
