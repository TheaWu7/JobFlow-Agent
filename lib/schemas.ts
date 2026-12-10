import { z } from "zod";

// ── Judge 结果 ──
// z.coerce.number() 把字符串 "4" 转成数字 4，根治 judge 偶尔输出字符串分数导致的「打分失败」
export const JudgeResultSchema = z.object({
  overall: z.coerce.number().int().min(1).max(5),
  dimensions: z.array(
    z.object({
      name: z.string(),
      score: z.coerce.number().int().min(1).max(5),
      comment: z.string(),
    }),
  ),
  strengths: z.array(z.string()).default([]),
  weaknesses: z.array(z.string()).default([]),
});
export type JudgeResult = z.infer<typeof JudgeResultSchema>;

// ── Artifact（resume / interview / review）──
// 分数走 function calling，应是真 number，所以用 z.number() 严格校验
const ResumeArtifactSchema = z.object({
  type: z.literal("resume"),
  title: z.string(),
  jdSummary: z.object({
    role: z.string(),
    seniority: z.string(),
    mustHave: z.array(z.string()),
    niceToHave: z.array(z.string()),
  }),
  matchScore: z.coerce.number().min(0).max(100),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  optimizations: z.array(
    z.object({
      section: z.string(),
      before: z.string(),
      after: z.string(),
      reason: z.string(),
    }),
  ),
});

const InterviewArtifactSchema = z.object({
  type: z.literal("interview"),
  title: z.string(),
  jdAnalysis: z.object({
    summary: z.string(),
    examPoints: z.array(z.string()),
  }),
  questions: z.array(
    z.object({
      id: z.string(),
      question: z.string(),
      focus: z.string(),
      answer: z.string(),
    }),
  ),
});

const ReviewArtifactSchema = z.object({
  type: z.literal("review"),
  title: z.string(),
  overallScore: z.coerce.number().min(0).max(100),
  dimensionScores: z.array(
    z.object({
      name: z.string(),
      score: z.coerce.number().min(0).max(100),
      evidence: z.string(),
    }),
  ),
  weaknessTags: z.array(z.string()),
  improvements: z.array(z.string()),
  practicePlan: z.array(z.string()),
  questions: z.array(
    z.object({
      question: z.string(),
      deeperMeaning: z.string(),
      idealAnswer: z.string(),
    }),
  ),
});

export const ArtifactSchema = z.discriminatedUnion("type", [
  ResumeArtifactSchema,
  InterviewArtifactSchema,
  ReviewArtifactSchema,
]);
