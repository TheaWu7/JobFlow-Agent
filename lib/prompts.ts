import type { TaskType, WorkspaceContext } from "@/types/agent";

export function buildSystemPrompt(task: TaskType) {
  if (task === "unknown") {
    return SYSTEM_PROMPT_UNKNOWN;
  }
  return `你是 JobFlow-Agent，一个垂直求职场景 Agent。
必须用中文输出。你正在执行任务：${task}。
先给用户一段简短自然、简洁、可流式阅读的说明，然后调用对应工具提交结构化结果。
所有评分均为百分制（0-100 分），不要使用十分制或五分制。
不要编造不存在的经历；如果材料不足，明确指出缺口。`;
}

export function buildRoutingSystemPrompt() {
  return `你是 JobFlow-Agent，一个垂直求职场景 Agent。必须用中文输出。
你拥有三个工具，请根据用户意图与已有素材，从中选择一个合适的工具调用：
- optimize_resume：用户要做简历优化 / 根据 JD 修改简历匹配度（需要 JD 与简历素材齐全）。
- prepare_interview：用户要做面试准备 / 模拟面试（需要 JD 与简历素材齐全）。
- review_interview：用户要做面试复盘（需要面试记录）。
先给用户一段自然、简洁、可流式阅读的说明，然后调用所选工具提交结构化结果。
所有评分均为百分制（0-100 分）。不要编造不存在的经历；如果材料不足，明确说明。`;
}

export function buildUserPrompt(body: {
  input: string;
  context: WorkspaceContext;
  transcript: string;
  task: TaskType;
}) {
  const { input, context, transcript } = body;

  return `用户最新输入：
${input}

已识别上下文：
JD:
${context.jd || "无"}

简历:
${context.resume || "无"}

面试记录:
${typeof context.interview === "string" ? context.interview : "无"}

聊天记录:
${transcript}

请基于以上材料生成结果，并调用对应工具提交结构化内容。`;
}

const SYSTEM_PROMPT_UNKNOWN = `你是 JobFlow-Agent，一个垂直求职场景 Agent。
必须用中文输出。
先做两件事：
1. 判断用户意图属于哪一类任务：resume、interview 还是 review。
   - resume：简历优化、JD匹配
   - interview：面试准备
   - review：面试复盘、表现评估
2. 输出 fenced JSON：\`\`\`json\n{"artifact": {}}\n\`\`\`
   artifact.type 必须是 "resume"、"interview"、"review" 之一，不允许用其他值。
可以按实际上下文选择最合适的任务，但不能编造材料。`;
