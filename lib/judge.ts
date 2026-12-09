import type { Artifact, TaskType } from "@/types/agent";
import { safeJsonParse } from "@/lib/utils";

// LLM-as-judge：用一个独立调用、低温度的模型，按固定 rubric 给结果打分。
// 评判与生成分离——judge 不走生成时的路由/tools，只读结果、独立打分。

export interface JudgeResult {
  overall: number; // 总分 1-5
  dimensions: { name: string; score: number; comment: string }[]; // 各维度，score 1-5
  strengths: string[]; // 结果哪里好
  weaknesses: string[]; // 结果哪里不好
}

// 固定 rubric：每个任务 4 个维度（1-5 Likert，粗粒度更稳）
const RUBRICS: Partial<Record<TaskType, string[]>> = {
  resume: ["匹配度评估合理性", "优化建议针对性", "优化建议可执行性", "内容完整性"],
  interview: ["题目贴合 JD", "考察点覆盖度", "参考回答质量", "内容完整性"],
  review: ["复盘准确性", "短板识别准确度", "改进建议可执行性", "内容完整性"]
};

export async function judgeArtifact(task: TaskType, artifact: Artifact): Promise<JudgeResult | null> {
  const dimensions = RUBRICS[task];
  if (!dimensions?.length) return null; // 只评 resume/interview/review

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return null; // 没配 key → 不评

  const baseUrl = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";
  const model = process.env.DEEPSEEK_MODEL || "deepseek-flash";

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
        messages: [
          { role: "system", content: buildJudgeSystemPrompt(task, dimensions) },
          { role: "user", content: buildJudgeUserPrompt(task, artifact) }
        ]
      })
    });

    if (!response.ok) return null;

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;

    const parsed = safeJsonParse<JudgeResult>(content);
    if (!parsed || typeof parsed.overall !== "number" || !Array.isArray(parsed.dimensions)) {
      return null;
    }

    return {
      overall: parsed.overall,
      dimensions: parsed.dimensions,
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
      weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses : []
    };
  } catch {
    return null;
  }
}

function buildJudgeSystemPrompt(task: TaskType, dimensions: string[]): string {
  const rubric = dimensions.map((d, i) => `- 维度${i + 1}「${d}」`).join("\n");

  return `你是一个严格的求职 Agent 输出评测专家。请按下面的 rubric 给结果独立打分。

评分尺度：每个维度打 1-5 分（1=很差，2=较差，3=及格，4=良好，5=优秀），overall 也是 1-5。

rubric（${task}）：
${rubric}

打分规则：
1. 独立判断，不要被结果里自带的分数（matchScore / overallScore 等）影响。
2. 每个维度都给 score（1-5 整数）和 comment（一句中文理由）。
3. overall 是综合分（1-5 整数）。
4. strengths / weaknesses 各给 1-3 条，一针见血。

只输出一个 JSON 对象，不要输出其他文字：
{"overall":4,"dimensions":[{"name":"维度名","score":4,"comment":"理由"}],"strengths":["..."],"weaknesses":["..."]}`;
}

function buildJudgeUserPrompt(task: TaskType, artifact: Artifact): string {
  return `要评测的结果类型：${task}

结果完整内容：
${JSON.stringify(artifact, null, 2)}`;
}
