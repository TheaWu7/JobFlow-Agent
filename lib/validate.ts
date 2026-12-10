// 规则层：零成本拦截格式/硬逻辑错误。通过返回 null，不通过返回原因字符串。
// 在 judge（贵）之前跑，坏结果直接判死，省下 LLM 评测成本。
// 结构字段的正确形状参考 lib/agentTools.ts 的 ARTIFACT_SCHEMAS，这里只做关键硬伤检查。

export function validateArtifact(value: unknown): string | null {
  if (!value || typeof value !== "object") return "不是对象";
  const a = value as Record<string, unknown>;

  const type = a.type;
  if (type !== "resume" && type !== "interview" && type !== "review") {
    return `非法 type：${String(type)}`;
  }

  if (type === "resume") {
    if (!isScore(a.matchScore)) return "resume.matchScore 缺失或越界（应 0-100）";
    if (!Array.isArray(a.optimizations)) return "resume.optimizations 缺失或不是数组";
  }

  if (type === "interview") {
    if (!Array.isArray(a.questions) || a.questions.length === 0) {
      return "interview.questions 缺失或为空";
    }
  }

  if (type === "review") {
    if (!isScore(a.overallScore)) return "review.overallScore 缺失或越界（应 0-100）";
    if (!Array.isArray(a.dimensionScores)) return "review.dimensionScores 缺失或不是数组";
  }

  return null; // 通过
}

function isScore(v: unknown): v is number {
  return typeof v === "number" && v >= 0 && v <= 100;
}
