import type { Artifact } from "@/types/agent";

// 根据 artifact 生成一句话摘要（前后端共用：后端落库用、前端 localStorage 用）。
export function historySummary(artifact: Artifact): string {
  if (artifact.type === "resume")
    return `匹配度 ${artifact.matchScore}，${
      Array.isArray(artifact.optimizations) ? artifact.optimizations.length : 0
    } 条优化建议`;
  if (artifact.type === "interview")
    return `${Array.isArray(artifact.questions) ? artifact.questions.length : 0} 道面试准备题目`;
  if (artifact.type === "review")
    return `综合评分 ${artifact.overallScore <= 10 ? artifact.overallScore * 10 : artifact.overallScore}，${
      Array.isArray(artifact.weaknessTags) ? artifact.weaknessTags.length : 0
    } 个短板标签`;
  return artifact.title;
}
