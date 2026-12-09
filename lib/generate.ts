import type { Artifact } from "@/types/agent";
import type { ChatRequest } from "@/lib/types";
import { buildRoutingSystemPrompt, buildSystemPrompt, buildUserPrompt } from "@/lib/prompts";
import {
  buildArtifactTools,
  buildSaveArtifactTool,
  parseArtifactToolArgs,
  parseModelArtifact,
  parseSaveArtifactArgs
} from "@/lib/agentTools";

// 非流式生成：和 chat 路由共用同一套 tools/prompt（含 ROUTING_MODE 路由逻辑），
// 只是 stream:false、直接返回 Artifact。给离线评测脚本（5.3）用，避免走 HTTP 流式解析。
export async function generateArtifact(body: ChatRequest): Promise<Artifact | null> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return null;

  const baseUrl = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";
  const model = process.env.DEEPSEEK_MODEL || "deepseek-v4-pro";

  const routingMode = process.env.ROUTING_MODE || "model";
  const useModelRouting = routingMode === "model";
  const tools = useModelRouting
    ? buildArtifactTools()
    : (() => {
        const tool = buildSaveArtifactTool(body.task);
        return tool ? [tool] : [];
      })();

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        stream: false,
        temperature: 0.35,
        messages: [
          {
            role: "system",
            content: useModelRouting ? buildRoutingSystemPrompt() : buildSystemPrompt(body.task)
          },
          { role: "user", content: buildUserPrompt(body) }
        ],
        ...(tools.length ? { tools } : {})
      })
    });

    if (!response.ok) return null;

    const data = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
          tool_calls?: Array<{ function?: { name?: string; arguments?: string } }>;
        };
      }>;
    };

    const message = data.choices?.[0]?.message;
    if (!message) return null;

    const content = message.content ?? "";
    const toolCall = message.tool_calls?.[0];

    // 按路由模式分派工具调用结果（和 streamDeepSeek 一致）
    if (useModelRouting) {
      if (toolCall?.function?.name) {
        const artifact = parseArtifactToolArgs(toolCall.function.name, toolCall.function.arguments ?? "");
        if (artifact) return artifact;
      }
    } else {
      const toolArtifact = toolCall?.function?.arguments
        ? parseSaveArtifactArgs(toolCall.function.arguments)
        : null;
      if (toolArtifact) return toolArtifact;
    }

    // 兜底：模型没走工具，从文本提取 JSON
    return parseModelArtifact(content);
  } catch {
    return null;
  }
}
