import type { TaskType, WorkspaceContext } from "@/types/agent";

// 固定回归样例：存「输入」（题目），不存输出。改 prompt 后重跑时，输出会重新生成。
export interface EvalSample {
  name: string;
  task: TaskType;
  input: string;
  context: WorkspaceContext;
  transcript: string;
}

// 占位样例，可替换成你自己的真实 JD / 简历 / 面试记录。
export const SAMPLES: EvalSample[] = [
  {
    name: "简历优化-前端JD",
    task: "resume",
    input: "帮我优化简历，匹配这个 JD",
    context: {
      jd: "高级前端工程师：负责核心业务前端，要求 3 年以上 React 经验，精通 TypeScript，有性能优化与工程化经验，能独立负责模块。",
      resume: "张三，3 年经验，在某公司做前端页面开发，用过 React，写过一些组件，配合后端联调接口。"
    },
    transcript: ""
  },
  {
    name: "面试准备-前端JD",
    task: "interview",
    input: "帮我准备这个 JD 的面试",
    context: {
      jd: "高级前端工程师：React、TypeScript、性能优化、构建工程化。",
      resume: "张三，3 年 React 经验，做过中后台项目。"
    },
    transcript: ""
  },
  {
    name: "面试复盘-一段记录",
    task: "review",
    input: "帮我复盘这次面试",
    context: {
      interview: "面试官问 React 虚拟 DOM 是什么，我答得比较浅，只说是 diff 算法。又让我讲项目难点，我讲了半天没说到重点，最后有点紧张。"
    },
    transcript: ""
  }
];
