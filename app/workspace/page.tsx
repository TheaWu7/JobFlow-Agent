"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { ArtifactPanel } from "@/components/ArtifactPanel";
import { ChatInput } from "@/components/ChatInput";
import { ChatPanelHeader } from "@/components/ChatPanelHeader";
import { MessageList } from "@/components/MessageList";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { cn } from "@/lib/utils";
import { EXPAND_ARTIFACT_KEY } from "@/lib/workspaceState";
import styles from "./page.module.css";

// 左右面板最小宽度（px），拖动时两侧都不会低于这个值
const MIN_CHAT_WIDTH = 360;
const MIN_ARTIFACT_WIDTH = 320;
// 右面板初始宽度占视口的比例
const DEFAULT_ARTIFACT_RATIO = 0.46;
const SPLIT_KEY = "interviewflow.workspace.splitRatio";

// 把右面板宽度夹到合法区间 [MIN_ARTIFACT, total - MIN_CHAT]，再换算成比例。
// 三个来源（localStorage 初始值、拖动、应用拉宽）都走这里，保证边界语义一致。
function clampSplitRatio(total: number, artifactWidth: number): number {
  // 上限：左栏至少要留 MIN_CHAT；极端窄容器下兜底不小于 MIN_ARTIFACT、不超过 total
  const maxArtifact = Math.min(Math.max(total - MIN_CHAT_WIDTH, MIN_ARTIFACT_WIDTH), total);
  const clamped = Math.min(Math.max(artifactWidth, MIN_ARTIFACT_WIDTH), maxArtifact);
  return clamped / total;
}

export default function WorkspacePage() {
  const {
    messages,
    input,
    attachments,
    artifact,
    artifactRequestId,
    trace,
    isStreaming,
    isReadingFiles,
    mobileView,
    setInput,
    setMobileView,
    handleFileChange,
    handleRemoveAttachment,
    handleSubmit,
    selectTask,
    handleReset,
    renameArtifact,
  } = useWorkspace();

  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // 右面板宽度占比（0~1），拖动分屏竖线时更新；持久化到 localStorage
  const [splitRatio, setSplitRatio] = useState<number>(() => {
    if (typeof window === "undefined") return DEFAULT_ARTIFACT_RATIO;
    const raw = window.localStorage.getItem(SPLIT_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 0 && parsed < 1 ? parsed : DEFAULT_ARTIFACT_RATIO;
  });

  // 拖动中状态：给竖线高亮、给 body 加 user-select:none 防止拖选文字
  const [isDragging, setIsDragging] = useState(false);

  const startDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    setIsDragging(true);
    const rect = container.getBoundingClientRect();
    const total = rect.width;

    // rAF 节流：把高频 pointermove 合并成每帧一次状态更新，避免掉帧
    let rafId = 0;
    let latestWidth = 0;
    let hasUpdate = false;

    const onMove = (ev: PointerEvent) => {
      const x = ev.clientX - rect.left;
      // 右边宽度 = 容器宽 - 指针位置
      latestWidth = total - x;
      if (hasUpdate) return;
      hasUpdate = true;
      rafId = requestAnimationFrame(() => {
        hasUpdate = false;
        setSplitRatio(clampSplitRatio(total, latestWidth));
      });
    };

    const onUp = () => {
      setIsDragging(false);
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  // 宽度变化写回 localStorage（记忆用户偏好）——只在拖动结束后写，避免拖动期间高频写
  useEffect(() => {
    if (typeof window === "undefined" || isDragging) return;
    window.localStorage.setItem(SPLIT_KEY, String(splitRatio));
  }, [splitRatio, isDragging]);

  // 挂载后校正一次比例（把 localStorage 里的旧值 clamp 到合法区间），
  // 并从 history「应用」跳转过来时：把右侧 Artifact 面板宽度拉到最大、切到 Artifact 视图
  useEffect(() => {
    if (typeof window === "undefined") return;
    const container = containerRef.current;
    if (!container) return;
    const total = container.getBoundingClientRect().width;

    if (window.localStorage.getItem(EXPAND_ARTIFACT_KEY) === "1") {
      window.localStorage.removeItem(EXPAND_ARTIFACT_KEY);
      // 窄屏（单栏）下也自动切到 Artifact 视图
      setMobileView("artifact");
      // 拉到最大：右面板宽度 = total - 左栏最小宽度
      setSplitRatio(clampSplitRatio(total, total - MIN_CHAT_WIDTH));
    } else {
      // 校正从 localStorage 读到的旧比例，避免历史极端值把左栏压过最小宽度
      setSplitRatio((current) => clampSplitRatio(total, current * total));
    }
  }, [setMobileView]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isStreaming]);

  return (
    <main
      ref={containerRef}
      className={cn(styles.workspace, isDragging && styles.workspaceDragging)}
      style={{ ["--split-ratio" as string]: splitRatio }}
    >
      {/* Mobile view toggles */}
      <div className={styles.mobileTabs}>
        <button
          className={cn(styles.mobileTab, mobileView === "chat" ? styles.mobileTabActive : styles.mobileTabInactive)}
          onClick={() => setMobileView("chat")}
          type="button"
        >
          Chat
        </button>
        <button
          className={cn(styles.mobileTab, mobileView === "artifact" ? styles.mobileTabActive : styles.mobileTabInactive)}
          onClick={() => setMobileView("artifact")}
          type="button"
        >
          Artifact
        </button>
      </div>

      {/* Chat Panel */}
      <section className={cn(styles.chatPanel, mobileView === "artifact" && styles.chatPanelHidden)}>
        <ChatPanelHeader onReset={handleReset} />

        {/* Messages */}
        <div ref={scrollRef} className={styles.messagesArea}>
          <MessageList messages={messages} isStreaming={isStreaming} trace={trace} />
        </div>

        {/* Input Form */}
        <ChatInput
          attachments={attachments}
          isStreaming={isStreaming}
          isReadingFiles={isReadingFiles}
          input={input}
          onInputChange={setInput}
          onSubmit={handleSubmit}
          onFileChange={handleFileChange}
          onRemoveAttachment={handleRemoveAttachment}
        />
      </section>

      {/* Artifact Aside */}
      <aside className={cn(styles.artifactAside, mobileView === "chat" && styles.artifactAsideHidden)}>
        <ArtifactPanel
          artifact={artifact}
          artifactId={artifactRequestId}
          onSelectTask={selectTask}
          onRenameArtifact={renameArtifact}
        />
      </aside>

      {/* 分屏拖动手柄（仅桌面端显示） */}
      <div
        className={cn(styles.resizeHandle, isDragging && styles.resizeHandleDragging)}
        onPointerDown={startDrag}
        role="separator"
        aria-orientation="vertical"
        aria-label="调整左右面板宽度"
        title="拖动调整宽度"
      />
    </main>
  );
}
