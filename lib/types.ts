import type { TaskType, WorkspaceContext } from "@/types/agent";

export interface ChatRequest {
  requestId: string;
  task: TaskType;
  input: string;
  context: WorkspaceContext;
  transcript: string;
  demoMode: boolean;
}
