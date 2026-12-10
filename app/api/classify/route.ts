import { safeJsonParse } from "@/lib/utils";
import { guardApi } from "@/lib/apiGuard";
import { record } from "@/lib/metrics";

export const runtime = "nodejs";

interface ClassifyRequest {
  pieces: string[];
}

type MaterialType = "jd" | "resume" | "interview" | "unknown";

interface ClassifyResult {
  index: number;
  type?: MaterialType;
  parts?: Array<{ type: MaterialType; text?: string }>;
}

const CLASSIFY_PROMPT = `你是一个文本分类与拆分器。输入是若干段文本，每段带一个 index（从 0 开始）。对每段做分类，必要时拆分。

类型有四种：
- jd：职位描述、岗位要求
- resume：个人简历、工作经历
- interview：面试对话记录、面试问答
- unknown：都不是

关键规则：
1. 单类文本：只返回 {"index": 0, "type": "jd"}，只给类型，不要重复输出原文
2. 混合文本（同一段里同时包含 JD 和简历）：返回 {"index": 0, "parts": [{"type": "jd", "text": "<第一段原文>"}, {"type": "resume"}]}。第一段原封不动保留原文 text；第二段只给 type、不要回传 text（它等于原文去掉第一段的剩余部分）
3. 标题/关键词权重最高（如"职位描述"→jd，"简历"→resume）
4. 只返回 JSON 数组，不要任何解释

返回格式（示例）：
[{"index": 0, "type": "jd"}, {"index": 1, "parts": [{"type": "jd", "text": "..."}, {"type": "resume"}]}]`;

export async function POST(request: Request) {
  const { response } = await guardApi(request);
  if (response) return response;

  const startedAt = Date.now();

  try {
    const body = (await request.json()) as ClassifyRequest;
    const { pieces } = body;

    if (!pieces?.length) {
      record("classify.done", { duration_ms: Date.now() - startedAt, status: 200 });
      return Response.json({ results: [] });
    }

    const results = await classifyWithLLM(pieces);
    record("classify.done", { duration_ms: Date.now() - startedAt, status: 200 });
    return Response.json({ results });
  } catch (error) {
    record("classify.error", {
      message: error instanceof Error ? error.message : "unknown",
      duration_ms: Date.now() - startedAt,
      status: 500
    }, "error");
    return Response.json({ results: [] });
  }
}

async function classifyWithLLM(pieces: string[]): Promise<ClassifyResult[]> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  const baseUrl = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";
  const model = process.env.DEEPSEEK_MODEL || "deepseek-v4-pro";

  if (!apiKey) {
    record("classify.no_api_key", {}, "warn");
    return [];
  }

  const piecesJson = pieces.map((text, index) => ({ index, text }));

  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      thinking: { type: "disabled" }, // 关闭思考模式
      max_tokens: 8192,
      messages: [
        { role: "system", content: CLASSIFY_PROMPT },
        {
          role: "user",
          content: `请分类以下 ${pieces.length} 段文本（每段已标注 index）：\n${JSON.stringify(piecesJson, null, 2)}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    record("classify.deepseek_error", { status: response.status }, "error");
    return [];
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) return [];

  const arr = safeJsonParse<ClassifyResult[]>(content);

  if (!Array.isArray(arr)) return [];

  return arr.filter((item) => {
    if (typeof item.index !== "number") return false;
    if (Array.isArray(item.parts) && item.parts.length) return true;
    return !!item.type;
  });
}
