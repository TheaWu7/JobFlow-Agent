import type { Artifact } from "@/types/agent";
import { safeJsonParse } from "@/lib/utils";
import { buildRoutingSystemPrompt, buildSystemPrompt, buildUserPrompt } from "@/lib/prompts";
import { buildArtifactTools, buildSaveArtifactTool, parseArtifactToolArgs, parseSaveArtifactArgs } from "@/lib/agentTools";
import { demoMessage, demoArtifact } from "@/lib/demoData";
import type { ChatRequest } from "@/lib/types";
import { guardApi } from "@/lib/apiGuard";
import { record } from "@/lib/metrics";
import { getIdempotentResult, setIdempotentResult } from "@/lib/idempotency";
import { persistArtifact } from "@/lib/supabase/artifacts";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const startedAt = Date.now();
  const { response, user } = await guardApi(request);
  if (response) return response;

  const body = (await request.json()) as ChatRequest;
  const encoder = new TextEncoder();
  record("chat.request", { task: body.task, demoMode: body.demoMode });

  const sseHeaders = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive"
  };

  // 防重入：同一个 requestId 已经出过结果 → 直接重放，不再调模型
  const cached = getIdempotentResult(body.requestId);
  if (cached) {
    record("chat.idempotent_hit", { task: body.task, demoMode: body.demoMode });
    const replay = new ReadableStream({
      async start(controller) {
        const send = (payload: unknown) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };
        send({ type: "trace", label: "命中幂等缓存，直接返回上次结果" });
        send({ type: "artifact", artifact: cached });
        send({ type: "done" });
        controller.close();
      }
    });
    return new Response(replay, { headers: sseHeaders });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        // 拦截 artifact：缓存结果（防重入）+ 后端落库（断网恢复）
        if (payload && typeof payload === "object" && (payload as { type?: string }).type === "artifact") {
          const artifact = (payload as { artifact: Artifact }).artifact;
          setIdempotentResult(body.requestId, artifact);
          void persistArtifact(user?.id ?? null, artifact, body.requestId);
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      try {
        send({ type: "trace", label: "API 已接收任务，开始编排模型请求" });
        if (body.demoMode) {
          await streamDemo(body, send);
        } else {
          await streamDeepSeek(body, send);
        }
        send({ type: "done" });
        record("chat.done", {
          duration_ms: Date.now() - startedAt,
          status: 200,
          task: body.task,
          demoMode: body.demoMode
        });
      } catch (error) {
        record("chat.error", {
          message: error instanceof Error ? error.message : "模型服务调用失败",
          duration_ms: Date.now() - startedAt,
          status: 500,
          task: body.task,
          demoMode: body.demoMode
        }, "error");
        send({
          type: "error",
          message: error instanceof Error ? error.message : "模型服务调用失败"
        });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, { headers: sseHeaders });
}

async function streamDeepSeek(body: ChatRequest, send: (payload: unknown) => void) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  const baseUrl = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";
  const model = process.env.DEEPSEEK_MODEL || "deepseek-v4-pro";

  if (!apiKey) {
    throw new Error("服务端未配置 DeepSeek API Key。请在 `.env.local` 或 Vercel Environment Variables 中设置。");
  }

  const routingMode = process.env.ROUTING_MODE || "model";
  const useModelRouting = routingMode === "model";
  const tools = useModelRouting
    ? buildArtifactTools()
    : (() => {
        const tool = buildSaveArtifactTool(body.task);
        return tool ? [tool] : [];
      })();

  send({
    type: "trace",
    label: useModelRouting ? "连接 DeepSeek，模型路由选择工具" : "连接 DeepSeek，使用结构化输出生成"
  });

  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      stream: true,
      temperature: 0.35,
      messages: [
        {
          role: "system",
          content: useModelRouting ? buildRoutingSystemPrompt() : buildSystemPrompt(body.task)
        },
        { role: "user", content: buildUserPrompt(body) },
      ],
      ...(tools.length ? { tools } : {}),
    }),
  });

  if (!response.ok || !response.body) {
    const message = await response.text();
    throw new Error(message || `DeepSeek 请求失败：${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";
  let toolName = "";
  let toolArgs = "";
  let visibleLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";

    for (const part of parts) {
      const line = part
        .split("\n")
        .find((item) => item.startsWith("data:"))
        ?.replace(/^data:\s*/, "");
      if (!line || line === "[DONE]") continue;
      const parsed = safeJsonParse<{
        choices?: Array<{
          delta?: {
            content?: string;
            tool_calls?: Array<{ index?: number; function?: { name?: string; arguments?: string } }>;
          };
        }>;
      }>(line);
      const delta = parsed?.choices?.[0]?.delta;
      if (!delta) continue;

      if (delta.content) {
        accumulated += delta.content;
        const visible = accumulated.split(/\n```/)[0];
        if (visible.length > visibleLength) {
          send({ type: "delta", text: visible.slice(visibleLength) });
          visibleLength = visible.length;
        }
      }
      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          // 只采集第一个工具调用（index 0），避免多工具调用时参数串扰
          if (tc.index != null && tc.index !== 0) continue;
          if (tc.function?.name) toolName = tc.function.name;
          if (tc.function?.arguments) toolArgs += tc.function.arguments;
        }
      }
    }
  }

  // 按路由模式分派工具调用结果
  if (useModelRouting) {
    if (toolName) {
      const artifact = parseArtifactToolArgs(toolName, toolArgs);
      if (artifact) {
        send({ type: "trace", label: `通过 ${toolName} 工具生成结果` });
        send({ type: "artifact", artifact });
        return;
      }
    }
  } else {
    const toolArtifact = toolArgs ? parseSaveArtifactArgs(toolArgs) : null;
    if (toolArtifact) {
      send({ type: "trace", label: "通过 save_artifact 工具生成结果" });
      send({ type: "artifact", artifact: toolArtifact });
      return;
    }
  }

  // 兜底：模型未调用工具或工具解析失败，退回从文本提取 JSON 的老路径
  const parsedArtifact = parseModelArtifact(accumulated);
  if (parsedArtifact) {
    send({ type: "trace", label: "工具未调用，回退文本解析" });
    send({ type: "artifact", artifact: parsedArtifact });
  } else {
    send({ type: "trace", label: "模型未返回标准 JSON，已保留聊天文本" });
  }
}

async function streamDemo(body: ChatRequest, send: (payload: unknown) => void) {
  send({ type: "trace", label: "Demo 模式启用，使用内置求职样例生成" });
  const text = demoMessage(body.task);
  for (const char of text) {
    send({ type: "delta", text: char });
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
  send({ type: "trace", label: "Demo Artifact 生成完成" });
  send({ type: "artifact", artifact: demoArtifact(body) });
}

function parseModelArtifact(raw: string): Artifact | null {
  const parsed = safeJsonParse<{ artifact?: Artifact }>(raw);
  if (parsed?.artifact?.type) {
    return parsed.artifact;
  }
  const direct = safeJsonParse<Artifact>(raw);
  if (direct?.type) {
    return direct;
  }
  return null;
}
