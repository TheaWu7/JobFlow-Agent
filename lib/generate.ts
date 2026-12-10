import type { Artifact } from "@/types/agent";
import type { ChatRequest, TokenUsage } from "@/lib/types";
import { buildRoutingSystemPrompt, buildSystemPrompt, buildUserPrompt } from "@/lib/prompts";
import {
  buildArtifactTools,
  buildSaveArtifactTool,
  parseArtifactToolArgs,
  parseModelArtifact,
  parseSaveArtifactArgs
} from "@/lib/agentTools";

export interface GenerateOutput {
  artifact: Artifact | null;
  usage: TokenUsage | null;
}

// 非流式生成：和 chat 路由共用同一套 tools/prompt（含 ROUTING_MODE 路由逻辑），
// 只是 stream:false、直接返回 Artifact + token 用量。给离线评测脚本（5.3）用。
export async function generateArtifact(body: ChatRequest): Promise<GenerateOutput> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return { artifact: null, usage: null };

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
        thinking: { type: "disabled" }, // 关闭思考模式（省成本）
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

    if (!response.ok) return { artifact: null, usage: null };

    const data = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
          tool_calls?: Array<{ function?: { name?: string; arguments?: string } }>;
        };
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };

    const usage = toUsage(data.usage);
    const message = data.choices?.[0]?.message;
    if (!message) return { artifact: null, usage };

    const content = message.content ?? "";
    const toolCall = message.tool_calls?.[0];

    let artifact: Artifact | null = null;
    if (useModelRouting) {
      if (toolCall?.function?.name) {
        artifact = parseArtifactToolArgs(toolCall.function.name, toolCall.function.arguments ?? "");
      }
    } else {
      artifact = toolCall?.function?.arguments ? parseSaveArtifactArgs(toolCall.function.arguments) : null;
    }

    // 兜底：模型没走工具，从文本提取 JSON
    if (!artifact) {
      artifact = parseModelArtifact(content);
    }

    // 临时调试：看解析失败时模型输出了什么
    if (!artifact) {
      console.log("[gen debug] 解析失败 | 工具:", toolCall?.function?.name, "| args 长度:", toolCall?.function?.arguments?.length, "| content 长度:", content.length);
      console.log("[gen debug] content 头:", JSON.stringify(content.slice(0, 300)));
      console.log("[gen debug] args 头:", JSON.stringify(toolCall?.function?.arguments?.slice(0, 300)));
    }

    return { artifact, usage };
  } catch {
    return { artifact: null, usage: null };
  }
}

function toUsage(usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }): TokenUsage | null {
  if (!usage) return null;
  return {
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    totalTokens: usage.total_tokens ?? 0
  };
}
