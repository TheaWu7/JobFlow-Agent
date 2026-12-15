"use client";

import type {
  AgentDecision,
  AgentTraceStep,
  ChatMessage,
  TaskType,
  UploadedAttachment,
  WorkspaceContext
} from "@/types/agent";
import { uid } from "@/lib/utils";

/**
 * 意图识别：识别输入里出现的所有"动作型"意图（对应三个工具）。
 * 这是唯一的意图匹配表，单意图路由（decideTask）与多意图检测（detectIntents）共用。
 * 只匹配明确的动作词（优化/准备/复盘等），避免把粘贴的 JD/简历正文误判成意图。
 * 返回去重后的意图列表，顺序即优先级：resume → interview → review。
 */
const intentPatterns: Array<{ task: TaskType; tests: RegExp[] }> = [
  {
    task: "resume",
    tests: [/简历.*(优化|定制|匹配|修改|改|润色|调整)/, /(优化|定制|匹配|修改|改|润色|调整).*简历/],
  },
  {
    task: "interview",
    tests: [/(模拟|开始|准备|来).*面试/, /面试准备/, /mock interview/i],
  },
  {
    task: "review",
    tests: [/(复盘|总结|分析).*面试/, /面试.*(复盘|总结|分析)/],
  },
];

export function detectIntents(input: string): TaskType[] {
  // 面试对话体（含"面试官/候选人"多轮问答）里，正文中顺带提到的
  // "优化简历""模拟面试"等词是记录内容，而非用户指令——
  // 此时只保留 review 意图，避免把一段面试记录误判成"简历优化 + 面试准备"。
  if (looksLikeInterviewTranscript(input)) {
    const reviewIntent = intentPatterns
      .find((item) => item.task === "review")!
      .tests.some((test) => test.test(input));
    return reviewIntent ? ["review"] : [];
  }

  const found = intentPatterns
    .filter((item) => item.tests.some((test) => test.test(input)))
    .map((item) => item.task);
  return [...new Set(found)];
}

export function buildMultiIntentMessage(intents: TaskType[]) {
  const labels = intents.map(taskLabel);
  return `我识别到你的消息里可能同时包含多个意图：${labels.join("、")}。为避免做错，请选择你想先执行哪一个。`;
}

export function createTrace(decision: AgentDecision): AgentTraceStep[] {
  return [
    { id: uid("trace"), label: "识别用户意图", status: "done" },
    {
      id: uid("trace"),
      label: `进入 ${taskLabel(decision.task)} workflow`,
      status: decision.task === "clarify" ? "pending" : "done"
    },
    {
      id: uid("trace"),
      label: decision.missing.length ? "发现缺失素材，准备追问" : "素材校验通过",
      status: decision.missing.length ? "running" : "done"
    },
    {
      id: uid("trace"),
      label: decision.missing.length ? "等待用户补充上下文" : "生成结构化 Artifact",
      status: decision.missing.length ? "pending" : "running"
    }
  ];
}

export function decideTask(
  input: string,
  context: WorkspaceContext
): AgentDecision {
  const task = detectIntents(input)[0] ?? inferTaskFromKeywords(input);
  const missing = missingMaterials(task, context);

  return {
    task: missing.length ? "clarify" : task,
    intendedTask: task,
    missing,
    userPrompt: input
  };
}

export function mergeContextFromInput(
  previous: WorkspaceContext,
  input: string,
  attachments: UploadedAttachment[],
  classified?: Array<{ type: "jd" | "resume" | "interview" | "unknown"; text: string }>,
): WorkspaceContext {
  const next = { ...previous };

  if (classified?.length) {
    for (const item of classified) {
      if (!item.text || !isSubstantialContent(item.text)) continue;
      if (item.type === "jd") {
        next.jd = item.text;
      } else if (item.type === "resume") {
        next.resume = item.text;
      } else if (item.type === "interview") {
        next.interview = item.text;
      }
      // unknown: skip
    }
    return next;
  }

  // fallback: regex heuristics
  const pieces = [input, ...attachments.map((item) => item.text)].filter(Boolean);
  const combined = pieces.join("\n\n");
  if (looksLikeJd(combined)) {
    next.jd = combined;
  }
  if (looksLikeResume(combined)) {
    next.resume = combined;
  }
  return next;
}

export function buildClarifyMessage(missing: AgentDecision["missing"], task: TaskType) {
  if (!missing.length) {
    return "我可以继续处理，但还不清楚你想做哪一种任务。你可以直接说：帮我优化简历、开始面试准备、复盘刚才的面试。";
  }
  const names = missing.map(materialLabel).join("、");
  const taskName = taskLabel(task);
  return `我可以继续处理 ${taskName}，但还缺少 ${names}。请直接把相关内容粘贴到聊天里，或通过附件补充，我会自动接上当前任务。`;
}

export function materialLabel(item: AgentDecision["missing"][number]) {
  const labels = {
    jd: "目标 JD",
    resume: "简历内容",
    interview: "完整面试记录"
  };
  return labels[item];
}

export function taskLabel(task: TaskType) {
  const labels: Record<TaskType, string> = {
    resume: "简历定制优化",
    interview: "面试准备",
    review: "面试智能复盘",
    clarify: "上下文补全",
    unknown: "自动识别任务类型"
  };
  return labels[task];
}

export function messagesToTranscript(messages: ChatMessage[]) {
  return messages
    .map((message) => `${message.role === "user" ? "用户" : "Agent"}：${message.content}`)
    .join("\n");
}

/**
 * 素材/关键词兜底：仅当输入里没有任何"动作词"（detectIntents 返回空）时才用到。
 * 靠关键词猜一个任务。只服务于单意图路由（decideTask），绝不参与多意图检测——
 * 否则会重新引入把"提到 JD/简历"误判成意图的问题。
 */
function inferTaskFromKeywords(input: string): TaskType {
  // 面试对话体是 review 的强信号，优先级最高（用户直接贴面试稿就能进入复盘）
  if (/复盘|短板|评分/.test(input) || looksLikeInterviewTranscript(input)) {
    return "review";
  }
  if (/JD|岗位|职位|简历|resume|cv/i.test(input)) {
    return "resume";
  }
  return "clarify";
}

function missingMaterials(task: TaskType, context: WorkspaceContext) {
  if (task === "resume") {
    return [
      !isSubstantialContent(context.jd) && "jd",
      !isSubstantialContent(context.resume) && "resume"
    ].filter(Boolean) as Array<"jd" | "resume">;
  }
  if (task === "interview") {
    return [
      !isSubstantialContent(context.jd) && "jd",
      !isSubstantialContent(context.resume) && "resume"
    ].filter(Boolean) as Array<"jd" | "resume">;
  }
  if (task === "review") {
    return [
      !isInterviewMaterial(context.interview) && "interview"
    ].filter(Boolean) as Array<"interview">;
  }
  return [];
}

function isSubstantialContent(text: string | undefined, minLength = 20): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (trimmed.length < minLength) return false;
  // 排除纯标题：仅由标题关键词 + 可选标点组成
  const titleOnlyRE =
    /^(目标\s*JD|JD|职位描述|岗位要求|任职要求|个人?简历|简历内容|面试记录|职位|职责)[，,。.\s]*$/i;
  if (titleOnlyRE.test(trimmed)) return false;
  return true;
}

function isInterviewMaterial(interview: WorkspaceContext["interview"]): boolean {
  return typeof interview === "string" && isSubstantialContent(interview);
}

/**
 * 判断输入文本是否"可能包含求职素材"（JD/简历/面试记录）。
 * 规则：有附件或输入 ≥ 50 字才触发 classify，闲聊短消息直接跳过。
 */
export function mightContainMaterial(input: string, hasAttachments: boolean): boolean {
  if (hasAttachments) return true;
  return input.trim().length >= 50;
}

/**
 * 本地正则分类 — 当能高置信度判断时返回结果，否则返回 null 交由 LLM 处理。
 * 用于避免对简单输入（如纯 JD 文本）发起不必要的 LLM API 调用。
 */
export function classifyByRegex(
  text: string,
): { type: "jd" | "resume" | "interview" | "unknown"; text: string } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const isJd = looksLikeJd(trimmed);
  const isResume = looksLikeResume(trimmed);
  const isInterview = looksLikeInterviewTranscript(trimmed);

  // 仅命中一种类型 → 高置信度，直接返回
  const matches = [isJd, isResume, isInterview].filter(Boolean);
  if (matches.length === 1) {
    if (isJd) return { type: "jd", text: trimmed };
    if (isResume) return { type: "resume", text: trimmed };
    if (isInterview) return { type: "interview", text: trimmed };
  }

  // 零或多命中 → 内容模糊或混合，交由 LLM 分类+拆分
  return null;
}

function looksLikeJd(text: string) {
  // 面试对话体不是 JD，即使里面提到了技能词
  if (looksLikeInterviewTranscript(text)) return false;
  if (/(岗位职责|任职要求|职位描述|JD|job description|requirements|responsibilities)/i.test(text)) return true;
  const lines = text.split('\n').filter(Boolean);
  if (lines.length < 3 || lines.length > 60) return false;
  const colonLines = lines.filter((l) => /[:：]/.test(l)).length;
  const hasNumericRequirements = /[0-9]+(年|年以上|months|day)/i.test(text);
  const hasSkills = /(熟练|精通|熟悉|掌握|react|vue|node|python|java|html|css)/i.test(text);
  return (colonLines > 2 && hasSkills) || (hasNumericRequirements && colonLines > 1);
}

function looksLikeResume(text: string) {
  // 面试对话体不是简历
  if (looksLikeInterviewTranscript(text)) return false;
  if (/(教育经历|工作经历|项目经历|专业技能|个人简历|resume|curriculum vitae|experience)/i.test(text)) return true;
  const lines = text.split('\n').filter(Boolean);
  if (lines.length < 5) return false;
  const hasTime = /(20[0-9]{2}[\s.-]*年|[0-9]{4}\s*[-~]\s*[0-9]{4}|至今|present|现在)/i.test(text);
  const hasJobTitle = /(工程师|经理|主管|负责|协调|参与|实习|助理|intern|developer|engineer)/i.test(text);
  return hasTime && hasJobTitle;
}

/**
 * 判断文本是否"像一段面试对话记录"（而非一句指令）。
 * 特征：出现"面试官/候选人"等角色称谓，且存在多轮问答（≥2 个角色发言）。
 * 用于把记录正文里顺带提到的动作词（优化简历/模拟面试等）与真实用户指令区分开，
 * 也让"直接粘贴面试稿"能自动路由到面试复盘。
 */
function looksLikeInterviewTranscript(text: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();

  // 明确标记：面试记录标题/角色称谓/问答格式
  const explicit =
    /(面试官|候选人|面试者|Q\d*[：:]|A\d*[：:]|问答环节|面试.*(记录|对话|过程))/i.test(trimmed);

  // 角色发言轮次：至少 2 处"面试官/候选人"式的对白开头
  const turns = (trimmed.match(/(面试官|发言人|面试者|Q\d*|A\d*)[：:]/gi) || []).length;

  return explicit && turns >= 2;
}

