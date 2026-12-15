"use client";

import type { AgentTraceStep, Artifact, ChatMessage, TaskType, UploadedAttachment, WorkspaceContext } from "@/types/agent";

const WORKSPACE_KEY = "interviewflow.workspace.v1";
// 标记"跳转到 workspace 时把右侧 Artifact 面板拉到最大宽度"
export const EXPAND_ARTIFACT_KEY = "interviewflow.workspace.expandArtifact";

export interface WorkspaceDraft {
  messages: ChatMessage[];
  input: string;
  attachments: UploadedAttachment[];
  context: WorkspaceContext;
  artifact: Artifact | null;
  artifactRequestId: string | null;
  trace: AgentTraceStep[];
  pendingTask: TaskType | null;
}

export const defaultWorkspaceDraft: WorkspaceDraft = {
  messages: [],
  input: "",
  attachments: [],
  context: {},
  artifact: null,
  artifactRequestId: null,
  trace: [],
  pendingTask: null
};

export function loadWorkspaceDraft(): WorkspaceDraft {
  if (typeof window === "undefined") {
    return defaultWorkspaceDraft;
  }
  const raw = window.localStorage.getItem(WORKSPACE_KEY);
  if (!raw) {
    return defaultWorkspaceDraft;
  }
  try {
    return { ...defaultWorkspaceDraft, ...JSON.parse(raw) };
  } catch {
    return defaultWorkspaceDraft;
  }
}

export function saveWorkspaceDraft(draft: WorkspaceDraft) {
  window.localStorage.setItem(WORKSPACE_KEY, JSON.stringify(draft));
}

export function clearWorkspaceDraft() {
  window.localStorage.removeItem(WORKSPACE_KEY);
  window.dispatchEvent(new Event("interviewflow-workspace-updated"));
}

// 把历史记录里的 Artifact 一键应用回 Workspace：
// 生成一个"全新"的草稿，清空聊天历史/输入/附件/执行步骤等，只保留要展示的 Artifact，
// 再派发同步事件让 workspace 页即时刷新（左侧聊天框回到干净状态）。
// 同时写入"展开右侧面板"标志，让 workspace 页挂载时把右侧区块宽度拉到最大。
export function applyArtifactToWorkspace(artifact: Artifact, artifactRequestId?: string | null) {
  if (typeof window === "undefined") {
    return;
  }
  saveWorkspaceDraft({
    ...defaultWorkspaceDraft,
    artifact,
    artifactRequestId: artifactRequestId ?? null
  });
  window.localStorage.setItem(EXPAND_ARTIFACT_KEY, "1");
  window.dispatchEvent(new Event("interviewflow-workspace-updated"));
}
