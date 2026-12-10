import type { TaskType, WorkspaceContext } from "@/types/agent";

export interface ChatRequest {
  requestId: string;
  task: TaskType;
  input: string;
  context: WorkspaceContext;
  transcript: string;
  demoMode: boolean;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}
