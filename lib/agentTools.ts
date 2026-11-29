import type { Artifact, TaskType } from "@/types/agent";
import { safeJsonParse } from "@/lib/utils";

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
  const parsed = safeJsonParse<Artifact>(raw);
  if (
    parsed &&
    (parsed.type === "resume" ||
      parsed.type === "interview" ||
      parsed.type === "review")
  ) {
    return parsed;
  }
  return null;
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
