import { ArtifactSchema } from "@/lib/schemas";

// 规则层：零成本拦截格式/硬逻辑错误。通过返回 null，不通过返回原因字符串。
// 结构校验用 zod 的 ArtifactSchema（声明式 + 精确报错），在 judge（贵）之前跑，省成本。
export function validateArtifact(value: unknown): string | null {
  const result = ArtifactSchema.safeParse(value);
  if (result.success) return null;

  const issue = result.error.issues[0];
  const path = issue.path.length ? issue.path.join(".") : "根";
  return `${path}: ${issue.message}`;
}
