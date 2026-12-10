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

const stringArray = { type: "array", items: { type: "string" } } as const;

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
      gaps: stringArray,
      optimizations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            section: { type: "string" },
            before: { type: "string" },
            after: { type: "string" },
            reason: { type: "string" }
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
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            question: { type: "string" },
            focus: { type: "string" },
            answer: { type: "string" }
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
      improvements: stringArray,
      practicePlan: stringArray,
      questions: {
        type: "array",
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
      "practicePlan",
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
