import type { Artifact, TaskType, WorkspaceContext } from "@/types/agent";
import type { TokenUsage } from "@/lib/types";
import { safeJsonParse } from "@/lib/utils";

// LLM-as-judge：用一个独立调用、低温度的模型，按固定 rubric 给结果打分。
// 评判与生成分离——judge 不走生成时的路由/tools，只读【原始输入 + 输出结果】独立打分。

export interface JudgeResult {
  overall: number; // 总分 1-5
  dimensions: { name: string; score: number; comment: string }[]; // 各维度，score 1-5
  strengths: string[]; // 结果哪里好
  weaknesses: string[]; // 结果哪里不好
}

export interface JudgeOutput {
  result: JudgeResult | null;
  usage: TokenUsage | null;
}

// 固定 rubric：每个任务 4 个维度（1-5 Likert，粗粒度更稳）
const RUBRICS: Partial<Record<TaskType, string[]>> = {
  resume: ["匹配度评估合理性", "优化建议针对性", "优化建议可执行性", "内容完整性"],
  interview: ["题目贴合 JD", "考察点覆盖度", "参考回答质量", "内容完整性"],
  review: ["复盘准确性", "短板识别准确度", "改进建议可执行性", "内容完整性"]
};

// few-shot 锚点：每 task 一对高分/低分样例，把 1-5 尺度「锚」住，减少打分漂移
const FEW_SHOT: Partial<Record<TaskType, { high: string; low: string }>> = {
  resume: {
    high: "「负责前端开发」→「用 React.memo + 虚拟列表把长列表渲染从 2s 降到 200ms」：具体、量化、直贴 JD 性能要求 → 针对性 5 分",
    low: "「负责前端开发」→「负责前端开发、参与项目迭代」：还是泛泛而谈、没体现 JD → 针对性 2 分",
  },
  interview: {
    high: "针对 JD 的「性能优化」考点，问「长列表渲染怎么优化」并追问首屏指标 → 贴合 JD 5 分",
    low: "问「介绍一下你自己」「你还有什么想问的」，与 JD 考察点无关 → 贴合 JD 2 分",
  },
  review: {
    high: "准确指出回答把「diff 算法」当成虚拟 DOM 全貌的偏差，并给出正确概念 → 准确性 5 分",
    low: "笼统说「整体不错、继续努力」，没抓住回答里的具体错误 → 准确性 2 分",
  },
};

export async function judgeArtifact(
  task: TaskType,
  artifact: Artifact,
  context?: WorkspaceContext,
): Promise<JudgeOutput> {
  const dimensions = RUBRICS[task];
  if (!dimensions?.length) return { result: null, usage: null }; // 只评 resume/interview/review

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return { result: null, usage: null }; // 没配 key → 不评

  const baseUrl = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";
  // judge 用独立模型（便宜），默认回退到 DEEPSEEK_MODEL；评判与生成分离 + 控成本
  const model = process.env.JUDGE_MODEL || process.env.DEEPSEEK_MODEL || "deepseek-flash";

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
        temperature: 0.1, // 低温度：评判要稳定（一致性）
        thinking: { type: "disabled" }, // 关闭思考模式
        messages: [
          { role: "system", content: buildJudgeSystemPrompt(task, dimensions) },
          { role: "user", content: buildJudgeUserPrompt(task, artifact, context) }
        ]
      })
    });

    if (!response.ok) return { result: null, usage: null };

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const message = data.choices?.[0]?.message;
    const content = message?.content;
    const usage = toUsage(data.usage);
    // 临时调试：看模型是不是输出了隐藏的 reasoning_content
    console.log(
      "[judge debug] content 长度:",
      content?.length,
      "| reasoning 长度:",
      message?.reasoning_content?.length,
      "| completion_tokens:",
      data.usage?.completion_tokens,
    );
    if (typeof content !== "string") return { result: null, usage };

    const parsed = safeJsonParse<JudgeResult>(content);
    if (!parsed || typeof parsed.overall !== "number" || !Array.isArray(parsed.dimensions)) {
      return { result: null, usage };
    }

    return {
      result: {
        overall: parsed.overall,
        dimensions: parsed.dimensions,
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
        weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses : []
      },
      usage
    };
  } catch {
    return { result: null, usage: null };
  }
}

function buildJudgeSystemPrompt(task: TaskType, dimensions: string[]): string {
  const rubric = dimensions.map((d, i) => `- 维度${i + 1}「${d}」`).join("\n");
  const shot = FEW_SHOT[task];
  const anchor = shot
    ? `\n\n打分锚点（few-shot 参考，帮助对齐尺度）：\n- 高分示例：${shot.high}\n- 低分示例：${shot.low}`
    : "";

  return `你是一个严格的求职 Agent 输出评测专家。请按下面的 rubric 给结果独立打分。

评分尺度：每个维度打 1-5 分（1=很差，2=较差，3=及格，4=良好，5=优秀），overall 也是 1-5。

rubric（${task}）：
${rubric}${anchor}

打分规则：
1. 【对照原始材料】判断输出的针对性/准确性，不要只看输出里自报的 summary/评分。
2. 每个维度都给 score（1-5 整数）和 comment（一句中文理由）。
3. overall 是综合分（1-5 整数）。
4. 重准确、轻冗长——内容对但啰嗦的，不要因为长就给高分。
5. strengths / weaknesses 各给 1-3 条，一针见血。

只输出一个 JSON 对象，不要输出其他文字：
{"overall":4,"dimensions":[{"name":"维度名","score":4,"comment":"理由"}],"strengths":["..."],"weaknesses":["..."]}`;
}

function buildJudgeUserPrompt(
  task: TaskType,
  artifact: Artifact,
  context?: WorkspaceContext,
): string {
  const material = context
    ? `原始材料：
JD：${context.jd || "无"}
简历：${context.resume || "无"}
面试记录：${typeof context.interview === "string" ? context.interview : "无"}`
    : "（无原始材料，仅基于输出自评）";

  return `要评测的结果类型：${task}

${material}

输出结果（artifact）：
${JSON.stringify(artifact, null, 2)}`;
}

function toUsage(usage?: {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}): TokenUsage | null {
  if (!usage) return null;
  return {
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    totalTokens: usage.total_tokens ?? 0,
  };
}
