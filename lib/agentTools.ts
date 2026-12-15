import type { Artifact, TaskType } from "@/types/agent";
import { safeJsonParse } from "@/lib/utils";
import { ArtifactSchema } from "@/lib/schemas";

export const SAVE_ARTIFACT_TOOL_NAME = "save_artifact";

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/**
 * 为指定任务返回 save_artifact 工具定义（OpenAI/DeepSeek function calling 格式）。
 * 字段结构与 types/agent.ts 中对应 Artifact 一一对应；未知任务返回 null（走老路径兜底）。
 */
export function buildSaveArtifactTool(task: TaskType): ToolDefinition | null {
  const parameters = ARTIFACT_SCHEMAS[task];
  if (!parameters) return null;
  return {
    type: "function",
    function: {
      name: SAVE_ARTIFACT_TOOL_NAME,
      description:
        "提交最终生成的结构化结果 Artifact。必须包含 type、title 及当前任务所需的全部字段。",
      parameters
    }
  };
}

/**
 * 解析模型 tool_call 返回的 arguments 字符串，校验 type 后返回 Artifact。
 */
export function parseSaveArtifactArgs(raw: string): Artifact | null {
  const result = ArtifactSchema.safeParse(safeJsonParse<unknown>(raw));
  return result.success ? result.data : null;
}

export const ARTIFACT_TOOL_NAMES: Record<string, TaskType | undefined> = {
  optimize_resume: "resume",
  prepare_interview: "interview",
  review_interview: "review"
};

/**
 * 返回三个功能工具（语义化命名）。模型在单次调用里自行路由，选择其中之一。
 * 每个工具的 parameters 对应 ARTIFACT_SCHEMAS 中该任务的 schema。
 */
export function buildArtifactTools(): ToolDefinition[] {
  return [
    {
      type: "function",
      function: {
        name: "optimize_resume",
        description:
          "根据目标 JD 优化用户简历，给出匹配度与修改建议。当用户需要简历优化 / 简历修改，且 JD 与简历素材齐全时调用。",
        parameters: ARTIFACT_SCHEMAS.resume
      }
    },
    {
      type: "function",
      function: {
        name: "prepare_interview",
        description:
          "基于 JD 与简历生成面试准备题目、考察点与参考回答。当用户需要面试准备 / 模拟面试，且素材齐全时调用。",
        parameters: ARTIFACT_SCHEMAS.interview
      }
    },
    {
      type: "function",
      function: {
        name: "review_interview",
        description:
          "复盘用户面试表现，给出评分、短板与改进建议。当用户需要面试复盘，且已有面试记录时调用。",
        parameters: ARTIFACT_SCHEMAS.review
      }
    }
  ];
}

/**
 * 按工具名解析 tool_call 返回的 arguments，并校验 artifact.type 与工具一致。
 */
export function parseArtifactToolArgs(name: string, raw: string): Artifact | null {
  const task = ARTIFACT_TOOL_NAMES[name];
  if (!task) return null;
  const result = ArtifactSchema.safeParse(safeJsonParse<unknown>(raw));
  if (!result.success || result.data.type !== task) return null;
  return result.data;
}

// 字符串数组 schema 工厂：通过 description 用自然语言约束条数
// （DeepSeek strict 模式不支持 minItems/maxItems，只能用 description 提示数量）。
const stringArray = (description: string) =>
  ({ type: "array", description, items: { type: "string" } }) as const;

const ARTIFACT_SCHEMAS: Record<string, Record<string, unknown>> = {
  resume: {
    type: "object",
    properties: {
      type: { type: "string", enum: ["resume"] },
      title: { type: "string" },
      jdSummary: {
        type: "object",
        properties: {
          role: { type: "string" },
          seniority: { type: "string" },
          mustHave: stringArray,
          niceToHave: stringArray
        },
        required: ["role", "seniority", "mustHave", "niceToHave"]
      },
      matchScore: { type: "number", description: "匹配度，百分制 0-100" },
      strengths: stringArray,
      gaps: stringArray("待补短板，最多 5 条，宁缺毋滥，只保留最关键、最核心的短板"),
      optimizations: {
        type: "array",
        description: "简历修改建议，只保留能直接提升 JD 匹配度、有必要改的内容，最多 6 条；没有强必要性的内容不要输出",
        items: {
          type: "object",
          properties: {
            section: { type: "string" },
            before: { type: "string" },
            after: { type: "string" },
            reason: { type: "string", description: "一句话说明修改理由，句式自然多样，不要套统一模板" }
          },
          required: ["section", "before", "after", "reason"]
        }
      }
    },
    required: [
      "type",
      "title",
      "jdSummary",
      "matchScore",
      "strengths",
      "gaps",
      "optimizations"
    ]
  },
  interview: {
    type: "object",
    properties: {
      type: { type: "string", enum: ["interview"] },
      title: { type: "string" },
      jdAnalysis: {
        type: "object",
        properties: {
          summary: { type: "string" },
          examPoints: stringArray
        },
        required: ["summary", "examPoints"]
      },
      questions: {
        type: "array",
        description: "面试题目，6 到 8 道，不要超过 8 道",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            question: { type: "string", description: "题目本身，一句话，直接提问即可，不要带“JD 提到”“JD 要求”之类的前缀" },
            focus: { type: "string", description: "考察点，一句话概括，控制在 50 字以内" },
            answer: { type: "string", description: "推荐答案，精简干练，切中要害，控制在 300 字以内，只保留最关键的参考话术" }
          },
          required: ["id", "question", "focus", "answer"]
        }
      }
    },
    required: ["type", "title", "jdAnalysis", "questions"]
  },
  review: {
    type: "object",
    properties: {
      type: { type: "string", enum: ["review"] },
      title: { type: "string" },
      overallScore: { type: "number", description: "综合评分，百分制 0-100" },
      dimensionScores: {
        type: "array",
        description: "维度评分，最多 5 个维度，相似类型合并评分",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            score: { type: "number", description: "维度评分，百分制 0-100" },
            evidence: { type: "string" }
          },
          required: ["name", "score", "evidence"]
        }
      },
      weaknessTags: stringArray,
      improvements: stringArray("改进建议，最多 6 条"),
      questions: {
        type: "array",
        description: "只挑回答偏差最明显的几道题做复盘分析，最多 8 道",
        items: {
          type: "object",
          properties: {
            question: { type: "string" },
            deeperMeaning: { type: "string" },
            idealAnswer: { type: "string" }
          },
          required: ["question", "deeperMeaning", "idealAnswer"]
        }
      }
    },
    required: [
      "type",
      "title",
      "overallScore",
      "dimensionScores",
      "weaknessTags",
      "improvements",
      "questions"
    ]
  }
};

// 兜底解析：模型没走工具、直接输出 fenced JSON 时，从文本里提取 artifact
export function parseModelArtifact(raw: string): Artifact | null {
  const wrapped = safeJsonParse<{ artifact?: unknown }>(raw);
  if (wrapped?.artifact) {
    const r = ArtifactSchema.safeParse(wrapped.artifact);
    if (r.success) return r.data;
  }
  const direct = ArtifactSchema.safeParse(safeJsonParse<unknown>(raw));
  return direct.success ? direct.data : null;
}
